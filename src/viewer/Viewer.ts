import type { CameraPose } from '../studio/design';
import { GLTF_PLANTS } from '../plants/gltfManifest';
import type { GltfPlantSet } from '../plants/gltf';
import { FOREST_ANGLE, FOREST_SUN, comparisonCamera, forestAnimationCameras } from './forestCamera';
import { PLANT_LABELS, type PlantInstance } from '../placement/forest';
import { RENDERERS } from '../renderers';
import { isFloatingMode } from '../core/style';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Points,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  observedCell,
  sourceLevel,
  ABSOLUTE_CUTS,
  levelFor,
  type ContributionLevel,
  sameForestPalette,
  type ContributionCalendar,
  type LayoutOptions,
  type ObservedCell,
  type RenderMode,
  type RenderOptions,
} from '../core';
import { nearestObservedCell } from '../geometry/grid';
import { assertExportSize, ExportError, isBlankImage, readPngSize } from '../exporter/png';
import { ContributionScene, DisposedError } from './ContributionScene';
import { loadImageFile } from './imageLoader';
import { LatestOnly, type LatestOutcome } from './latest';

export { DisposedError, ModeUnavailableError } from './ContributionScene';
export { ImageLoadError, SUPPORTED_IMAGE_TYPES } from './imageLoader';

export interface ExportRequest {
  forestFraming?: 'overview' | 'close' | 'readme';
  width: number;
  height: number;
  /**
   * 'current': exactly what the camera sees now (zoom included; the export
   * aspect may crop or extend the sides). 'fit': same viewing direction, but
   * re-framed so the whole year fits the export size.
   */
  framing: 'current' | 'fit';
  /** Transparent background (otherwise the current background colour). */
  transparent: boolean;
}

export interface ExportResult {
  blob: Blob;
  width: number;
  height: number;
}

export type ForestModel = 'procedural' | 'kenney';

export class WebGLUnavailableError extends Error {
  override name = 'WebGLUnavailableError';
}

/** A real observed day under the pointer. Never an interpolated value. */
export interface InspectResult extends ObservedCell {
  level?: ContributionLevel;
  plant?: { band: PlantInstance['band']; species: string };
  clientX: number;
  clientY: number;
  /** True when the visible surface is smoothed, so its height differs from this real value. */
  surfaceSmoothed: boolean;
}

export type CameraPreset = 'default' | 'top' | 'front' | 'angle';
export const CAMERA_PRESETS: readonly CameraPreset[] = ['default', 'top', 'front', 'angle'];

export interface ViewerInit {
  options?: Partial<RenderOptions>;
  /** Week/day spacing. Default 1 × 1. */
  layout?: LayoutOptions;
  onError?: (error: Error) => void;
  /** Called with the day under the pointer (hover with a mouse, tap on touch), or null. */
  onInspect?: (result: InspectResult | null) => void;
}

export interface ViewerDebugInfo {
  mode: RenderMode | null;
  heightScale: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  sceneObjects: number;
  modeObjects: number;
  camera: [number, number, number];
  target: [number, number, number];
  /** Max world-space Y of the rendered surface, including style and lift. */
  maxSurfaceY: number;
}

const FOV = 40;
const PRESET_DIRECTIONS: Record<CameraPreset, Vector3> = {
  default: new Vector3(0.18, 0.8, 1).normalize(),
  top: new Vector3(0, 1, 0.0001).normalize(),
  front: new Vector3(0, 0.28, 1).normalize(),
  angle: new Vector3(-0.9, 0.75, 0.9).normalize(),
};
/**
 * On portrait screens (aspect below this) the default view looks along the
 * weeks instead of across them, so the long, thin year fills a tall screen.
 */
const PORTRAIT_ASPECT = 0.8;
const PORTRAIT_DEFAULT = new Vector3(1, 1.1, 0.35).normalize();
/** A tap moves less than this (px) and lasts less than TAP_MS. */
const TAP_SLOP_PX = 8;
const TAP_MS = 400;
/** Fraction of the viewport (NDC) the data bounds may fill on reset. */
const FRAME_FILL = 0.88;

/**
 * Framework-free facade: WebGL, camera, controls and the render loop around a
 * ContributionScene (which owns data, geometry and mode renderers).
 *
 * Ownership (released in dispose(), in this order):
 *  animation frame → pointer listeners → ResizeObserver → OrbitControls →
 *  ContributionScene (renderer materials + shared geometry + user image) →
 *  highlight marker (geometry + material) → lights → WebGLRenderer → canvas.
 */
export class Viewer {
  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly content: ContributionScene;
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private modelLoad: Promise<GltfPlantSet> | null = null;
  private kenney: GltfPlantSet | null = null;
  private modelRequest = 0;
  private forestModel: ForestModel = 'procedural';
  private readonly hemisphere = new HemisphereLight(0xdfefff, 0x1b2330, 0.8);
  private readonly sun = new DirectionalLight(0xffffff, 1.6);
  private readonly lights: Array<AmbientLight | HemisphereLight | DirectionalLight>;
  private readonly resizeObserver: ResizeObserver;
  private readonly onError?: (error: Error) => void;
  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.onError?.(new WebGLUnavailableError('The WebGL context was lost.'));
  };

  private readonly imageLoads = new LatestOnly();
  private readonly onInspect?: (result: InspectResult | null) => void;
  private readonly raycaster = new Raycaster();
  private readonly marker: Mesh<SphereGeometry, MeshBasicMaterial>;
  private inspected: InspectResult | null = null;
  private pendingHover: { x: number; y: number } | null = null;
  private pointerDown: { x: number; y: number; t: number; id: number } | null = null;
  private preset: CameraPreset = 'default';
  private forestPose: CameraPose | null = null;
  private frame = 0;
  private disposed = false;
  /** True once the user orbits/zooms; until then resizes keep re-framing the data. */
  private userMovedCamera = false;
  private readonly handleControlsStart = () => {
    this.userMovedCamera = true;
  };

  constructor(container: HTMLElement, init: ViewerInit = {}) {
    this.container = container;
    this.onError = init.onError;
    this.onInspect = init.onInspect;
    // Validates options before any GPU work.
    this.content = new ContributionScene(init.options, init.layout);

    try {
      this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      this.content.dispose();
      throw new WebGLUnavailableError(`WebGL is not available: ${(e as Error).message}`);
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    const sun = this.sun;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.0002;
    sun.shadow.autoUpdate = false;
    sun.position.set(-20, 40, 25);
    this.lights = [new AmbientLight(0xffffff, 0.35), this.hemisphere, sun];
    this.scene.add(...this.lights, this.content.root, this.content.floatingStage.ground);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = this.content.getOptions().mode === 'forest';
    // Full 360° horizontal orbit; stay above the base plane vertically.
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.autoRotateSpeed = 0.8;

    this.marker = new Mesh(new SphereGeometry(0.28, 16, 12), new MeshBasicMaterial({ color: 0xffffff }));
    this.applyCellScale();
    this.marker.name = 'jandikit-inspect-marker';
    this.marker.visible = false;
    this.marker.renderOrder = 10;
    this.scene.add(this.marker);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);

    this.applyBackground();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.loop();
  }

  /** Throws CalendarValidationError on bad data; the previous view stays intact. */
  setData(calendar: ContributionCalendar): void {
    this.assertAlive();
    this.content.setData(calendar);
    this.updateStage();
    this.applyCellScale();
    this.setInspected(null);
    this.resetCamera();
  }

  /**
   * Changes week/day spacing. Every day, its order, height and UVs stay the
   * same; only positions spread out or squeeze together. The camera is not
   * forced back to its start: it is re-framed only if the user has not moved it,
   * otherwise only its zoom limits follow the new size.
   */
  setLayout(layout: LayoutOptions): void {
    this.assertAlive();
    if (!this.content.setLayout(layout)) return;
    this.updateStage();
    this.applyCellScale();
    if (this.inspected) this.setInspected({ ...this.inspected });
    if (!this.userMovedCamera) {
      this.resetCamera();
    } else {
      const direction = this.camera.position.clone().sub(this.controls.target).normalize();
      const { distance } = this.frame3d(this.camera.clone(), direction);
      this.controls.minDistance = this.content.mode === 'forest' ? 0.8 : Math.max(3, distance * 0.15);
      this.controls.maxDistance = Math.max(distance * 3, this.camera.position.distanceTo(this.controls.target));
      this.controls.update();
    }
  }

  getLayout(): Readonly<LayoutOptions> {
    return this.content.getLayout();
  }

  /** Pick tolerances and the marker follow the cell size, so compact layouts stay precise. */
  private applyCellScale(): void {
    const { x, z } = this.content.spacing;
    const cell = Math.min(x, z);
    this.raycaster.params.Points.threshold = 0.35 * cell;
    this.raycaster.params.Line.threshold = 0.3 * cell;
    this.marker.scale.setScalar(this.content.mode === 'forest' ? 0.28 : Math.max(0.5, cell));
  }

  setOptions(next: Partial<RenderOptions>): void {
    this.assertAlive();
    const previousOptions = this.content.getOptions();
    const prevHeight = this.content.getBounds()?.height;
    const prevMode = this.content.mode;
    if (prevMode === 'forest' && next.mode === 'original') this.forestPose = this.getCameraPose();
    this.content.setOptions(next);
    this.updateStage();
    const options = this.content.getOptions();
    if (options.background !== previousOptions.background) this.applyBackground();
    const modeChanged = this.content.mode !== prevMode;
    if (modeChanged) {
      this.applyCellScale();
      this.controls.enablePan = this.content.mode === 'forest';
      if (this.userMovedCamera) {
        const direction = this.camera.position.clone().sub(this.controls.target).normalize();
        const { distance } = this.frame3d(this.camera.clone(), direction);
        const current = this.camera.position.distanceTo(this.controls.target);
        this.controls.minDistance = this.content.mode === 'forest' ? 0.8 : Math.min(current, Math.max(3, distance * 0.15));
        this.controls.maxDistance = Math.max(current, distance * 3);
      }
    }
    if (modeChanged && this.content.mode === 'original') {
      this.setCameraPreset('top');
    } else if (prevMode === 'original' && this.content.mode === 'forest') {
      this.preset = 'default';
      if (this.forestPose) this.setCameraPose(this.forestPose);
      else this.resetCamera();
    } else if (!this.userMovedCamera && (modeChanged || prevHeight !== this.content.getBounds()?.height)) {
      this.resetCamera();
    }
    // Keep the marker on the real day's (possibly rescaled) height.
    const paletteChanged = this.content.mode === 'forest' && !sameForestPalette(previousOptions.forestPalette, options.forestPalette);
    if (modeChanged || paletteChanged || (this.content.mode === 'forest' && next.mapping && this.inspected)) this.setInspected(null);
    else if (this.inspected) this.setInspected({ ...this.inspected, surfaceSmoothed: this.surfaceSmoothed() });
  }

  /**
   * The real observed day under a viewport point, or null. Whatever is hit
   * (smoothed surface, wireframe line, point), the result is resolved to the
   * nearest actual day and reports that day's own date and count.
   */
  inspectAt(clientX: number, clientY: number): InspectResult | null {
    this.assertAlive();
    const map = this.content.heightmap;
    const geometry = this.content.contributionGeometry;
    if (!map || !geometry) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.content.root, true);
    // Points have no surface to occlude each other: among the points within the
    // pick tolerance, take the one closest to the pointer ray, not the camera.
    const hit = hits[0]?.object instanceof Points
      ? hits.reduce((best, h) => ((h.distanceToRay ?? Infinity) < (best.distanceToRay ?? Infinity) ? h : best))
      : hits[0];
    if (!hit) return null;

    if (this.content.mode === 'forest' || this.content.mode === 'original') {
      const plant = this.content.resolvePlantHit(hit);
      if (!plant) {
        const day = this.content.resolveGroundHit(hit);
        return day ? {
          ...day, clientX, clientY, surfaceSmoothed: false,
          level: this.content.mode === 'original'
            ? sourceLevel(map, day.week, day.weekday) ?? levelFor(day.count, ABSOLUTE_CUTS)
            : this.content.contributionLevel(day.count),
        } : null;
      }
      const { week, weekday, date, count, band, level, plantSpecies: species } = plant;
      return { week, weekday, date, count, level, clientX, clientY, surfaceSmoothed: false, plant: { band, species: this.forestModel === 'kenney' ? GLTF_PLANTS[species].label : PLANT_LABELS[species] } };
    }

    let cell: { week: number; weekday: number } | null;
    if (hit.object instanceof Points && hit.index !== undefined) {
      const index = geometry.layout.pointCells[hit.index];
      cell = index === undefined ? null : { week: Math.floor(index / map.days), weekday: index % map.days };
    } else {
      cell = nearestObservedCell(map, hit.point.x, hit.point.z, this.content.spacing);
    }
    const day = cell ? observedCell(map, cell.week, cell.weekday) : null;
    return day ? { ...day, clientX, clientY, surfaceSmoothed: this.surfaceSmoothed() } : null;
  }

  clearInspect(): void {
    this.setInspected(null);
  }

  get inspectedDay(): InspectResult | null {
    return this.inspected;
  }

  /** Frame the data from a preset direction ('default' is the initial view). */
  setCameraPreset(preset: CameraPreset): void {
    if (!CAMERA_PRESETS.includes(preset)) throw new RangeError(`Unknown camera preset: ${String(preset)}`);
    this.preset = preset;
    this.resetCamera();
  }

  getCameraPose(): CameraPose {
    return { position: this.camera.position.toArray(), target: this.controls.target.toArray() };
  }

  setCameraPose(pose: CameraPose): void {
    this.assertAlive();
    // Flush pending damping before applying the imported position.
    const damping = this.controls.enableDamping, rotate = this.controls.autoRotate;
    this.controls.enableDamping = false;
    this.controls.autoRotate = false;
    this.controls.update();
    this.camera.position.fromArray(pose.position);
    this.controls.target.fromArray(pose.target);
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.controls.minDistance = Math.min(this.controls.minDistance, distance);
    this.controls.maxDistance = Math.max(this.controls.maxDistance, distance);
    this.camera.far = Math.max(this.camera.far, distance * 10);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.controls.enableDamping = damping;
    this.controls.autoRotate = rotate;
    this.userMovedCamera = true;
  }

  get cameraPreset(): CameraPreset {
    return this.preset;
  }

  setAutoRotate(on: boolean): void {
    this.assertAlive();
    this.controls.autoRotate = on;
  }

  setMode(mode: RenderMode): void {
    this.setOptions({ mode });
  }

  getOptions(): Readonly<RenderOptions> {
    return this.content.getOptions();
  }

  /**
   * Loads a PNG/JPEG/WebP file as the Image-mode texture. If another load starts
   * before this one finishes, this one resolves 'superseded' and changes nothing.
   * Throws ImageLoadError on a bad file; the previous image stays.
   */
  async loadImage(file: File): Promise<LatestOutcome> {
    this.assertAlive();
    return this.imageLoads.run(
      () => loadImageFile(file),
      (img) => {
        if (!this.disposed) this.content.setImage(img);
      },
    );
  }

  clearImage(): void {
    this.assertAlive();
    this.imageLoads.cancel();
    this.content.setImage(null);
  }

  async setForestModel(model: ForestModel): Promise<void> {
    this.assertAlive();
    const request = ++this.modelRequest;
    if (model === 'kenney' && !this.kenney) {
      this.modelLoad ??= import('../plants/gltf').then(({ loadGltfPlantSet }) => loadGltfPlantSet(async (file) => {
        const response = await fetch(`${import.meta.env.BASE_URL}models/kenney-nature/${file}`);
        if (!response.ok) throw new Error(`Couldn't load ${file} (HTTP ${response.status}).`);
        return response.arrayBuffer();
      })).then((result) => {
        if (this.disposed) result.dispose();
        else this.kenney = result;
        return result;
      }).finally(() => { this.modelLoad = null; });
      await this.modelLoad;
    }
    if (this.disposed || request !== this.modelRequest) return;
    this.content.setPlantSources(model === 'kenney' ? this.kenney?.sources : undefined);
    this.forestModel = model;
    this.setInspected(null);
    this.updateStage();
  }

  async measureForestFrames(durationMs = 1200) {
    if (this.content.mode !== 'forest') throw new Error('Select Forest before measuring frames.');
    const timestamp = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
    const start = await timestamp();
    let end = start;
    let frames = 0;
    while (end - start < durationMs && !this.disposed) {
      end = await timestamp();
      frames++;
    }
    return {
      ...this.getDebugInfo(), model: this.forestModel,
      fps: frames * 1000 / Math.max(1, end - start),
      assetBytes: this.forestModel === 'kenney' ? this.kenney?.byteLength : 0,
      assetLoadMs: this.forestModel === 'kenney' ? this.kenney?.loadMs : 0,
    };
  }

  get hasImage(): boolean {
    return this.content.imageTexture !== null;
  }

  /** Re-frame the data from the current preset direction (bounds-based). */
  resetCamera(): void {
    this.assertAlive();
    const direction =
      this.preset === 'default' && this.content.mode === 'original' ? PRESET_DIRECTIONS.top :
      this.preset === 'default' && this.camera.aspect < PORTRAIT_ASPECT ? PORTRAIT_DEFAULT :
      this.preset === 'default' && this.content.mode === 'forest' ? new Vector3(...FOREST_ANGLE).normalize() : PRESET_DIRECTIONS[this.preset];
    const { target, distance } = this.frame3d(this.camera, direction);
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(direction, distance);
    this.controls.minDistance = this.content.mode === 'forest' ? 0.8 : Math.max(3, distance * 0.15);
    this.controls.maxDistance = distance * 3;
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.userMovedCamera = false;
  }

  /**
   * Target and the closest distance (along `direction`) at which every corner of
   * the data bounds fits `camera`'s view. Leaves `camera` positioned there.
   */
  private frame3d(camera: PerspectiveCamera, direction: Vector3, includeShadow = true): { target: Vector3; distance: number } {
    const bounds = this.content.getBounds();
    const halfW = (bounds?.width ?? 51) / 2;
    const halfD = (bounds?.depth ?? 6) / 2;
    const dataHeight = this.content.mode === 'forest' || this.content.mode === 'original' ? 0 : this.content.getOptions().heightScale;
    const top = Math.max(dataHeight, bounds?.height ?? 0, 1);
    const target = new Vector3(0, top / 3, 0);
    const corners: Vector3[] = [];
    for (const x of [-halfW, halfW]) for (const y of [bounds?.minY ?? 0, top]) for (const z of [-halfD, halfD]) corners.push(new Vector3(x, y, z));

    if (bounds && includeShadow && this.content.floatingStage.ground.visible) {
      const floorY = this.content.floatingStage.ground.position.y;
      const heightAboveFloor = bounds.height - floorY;
      const castX = -this.sun.position.x / this.sun.position.y * heightAboveFloor;
      const castZ = -this.sun.position.z / this.sun.position.y * heightAboveFloor;
      for (const x of [-halfW + Math.min(0, castX), halfW + Math.max(0, castX)]) {
        for (const z of [-halfD + Math.min(0, castZ), halfD + Math.max(0, castZ)]) corners.push(new Vector3(x, floorY, z));
      }
    }
    const fits = (distance: number) => {
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return corners.every((c) => {
        const p = c.clone().project(camera);
        return p.z < 1 && Math.abs(p.x) <= FRAME_FILL && Math.abs(p.y) <= FRAME_FILL;
      });
    };
    camera.near = 0.1;
    camera.far = 2000;
    camera.updateProjectionMatrix();
    let lo = 1;
    let hi = 1000;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    camera.position.copy(target).addScaledVector(direction, hi);
    camera.lookAt(target);
    camera.far = hi * 10;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return { target, distance: hi };
  }

  /**
   * Renders one frame at the requested size and encodes it as PNG.
   *
   * The drawing buffer is resized, rendered and handed to toBlob() within one
   * task (toBlob copies the bitmap synchronously), then restored before the
   * browser can composite — so the screen never shows the export frame and
   * preserveDrawingBuffer stays off. The result is checked to be a real PNG of
   * the right size with visible content.
   */
  async exportPng(request: ExportRequest): Promise<ExportResult> {
    this.assertAlive();
    if (!this.content.getBounds()) throw new ExportError('There is nothing to export yet.', 'empty');
    const gl = this.renderer.getContext();
    const max = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, this.renderer.capabilities.maxTextureSize);
    const { width, height } = request;
    assertExportSize(width, height, max);

    const fixedForestCamera = this.content.mode === 'forest' && request.forestFraming
      ? comparisonCamera(this.content.getBounds()!, request.forestFraming, width, height).camera
      : null;
    const currentCamera = this.camera.clone();
    const camera = fixedForestCamera ?? currentCamera;
    if (!fixedForestCamera) {
      currentCamera.aspect = width / height;
      if (request.framing === 'fit') {
        const direction = currentCamera.position.clone().sub(this.controls.target).normalize();
        this.frame3d(currentCamera, direction, !request.transparent);
      } else {
        currentCamera.updateProjectionMatrix();
        currentCamera.updateMatrixWorld();
      }
    }

    const blobPromise = this.captureExport(width, height, request.transparent, () => {
      this.renderer.render(this.scene, camera);
      return new Promise<Blob | null>((resolve) => this.renderer.domElement.toBlob(resolve, 'image/png'));
    });

    const blob = await blobPromise;
    if (!blob) throw new ExportError('The browser could not encode the PNG.', 'encode');
    const size = readPngSize(new Uint8Array(await blob.slice(0, 24).arrayBuffer()));
    if (size.width !== width || size.height !== height) {
      throw new ExportError(`The PNG is ${size.width}×${size.height}, expected ${width}×${height}.`, 'encode');
    }
    if (await this.looksBlank(blob)) {
      throw new ExportError('The capture came out empty. Try again, or check that WebGL is working.', 'empty');
    }
    return { blob, width, height };
  }

  /** Decodes a small copy of the PNG and checks it has visible content. */
  private captureExport<T>(width: number, height: number, transparent: boolean, capture: () => T): T {
    const prevRatio = this.renderer.getPixelRatio();
    const prevBackground = this.scene.background;
    const markerVisible = this.marker.visible;
    const ground = this.content.floatingStage.ground;
    const groundVisible = ground.visible;
    try {
      this.marker.visible = false;
      if (transparent) {
        ground.visible = false;
        this.scene.background = null;
        this.renderer.setClearColor(0x000000, 0);
      }
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height, false);
      return capture();
    } finally {
      this.marker.visible = markerVisible;
      ground.visible = groundVisible;
      this.scene.background = prevBackground;
      if (transparent) this.applyBackground();
      this.renderer.setPixelRatio(prevRatio);
      this.applySize();
      this.renderer.render(this.scene, this.camera);
    }
  }

  async exportGif(request: { width: number; height: number; transparent: boolean;
    motion: 'orbit' | 'swing'; fps: number; frames: number }): Promise<ExportResult> {
    this.assertAlive();
    const { width, height, transparent, motion, fps, frames } = request;
    assertExportSize(width, height, 800);
    const { encodeGif } = await import('../exporter/gif');
    this.assertAlive();
    const bounds = this.content.getBounds();
    if (this.content.mode !== 'forest' || !bounds) throw new ExportError('Select Forest to export an animated GIF.', 'empty');
    if (!Number.isInteger(fps) || fps < 1 || fps > 30 || !Number.isInteger(frames) || frames < 2 || frames > 120) {
      throw new ExportError('Invalid GIF timing.', 'size');
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new ExportError('GIF capture requires a 2D canvas.', 'unavailable');
    const cameras = forestAnimationCameras(bounds, motion, frames, width, height);
    const source = this.renderer.domElement;
    const renderer = this.renderer, scene = this.scene;
    const pixels = this.captureExport(width, height, transparent, () => encodeGif((function* () {
      for (const camera of cameras) {
        renderer.render(scene, camera);
        context.clearRect(0, 0, width, height);
        context.drawImage(source, 0, 0);
        yield context.getImageData(0, 0, width, height).data;
      }
    })(), width, height, fps));
    return { blob: new Blob([pixels], { type: 'image/gif' }), width, height };
  }

  private async looksBlank(blob: Blob): Promise<boolean> {
    try {
      const bitmap = await createImageBitmap(blob, { resizeWidth: 128, resizeHeight: 64, resizeQuality: 'medium' });
      const probe = document.createElement('canvas');
      probe.width = 128;
      probe.height = 64;
      const ctx = probe.getContext('2d');
      if (!ctx) return false;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return isBlankImage(ctx.getImageData(0, 0, 128, 64).data);
    } catch {
      return false; // cannot verify here; the size check already passed
    }
  }

  /** On-screen canvas size in CSS px and the device pixel ratio (for 'view' exports). */
  getViewportSize(): { width: number; height: number; pixelRatio: number } {
    return {
      width: Math.max(1, this.container.clientWidth),
      height: Math.max(1, this.container.clientHeight),
      pixelRatio: window.devicePixelRatio || 1,
    };
  }

  getDebugInfo(): ViewerDebugInfo {
    return {
      mode: this.content.mode,
      heightScale: this.content.getOptions().heightScale,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      sceneObjects: this.scene.children.length,
      modeObjects: this.content.root.children.length,
      camera: this.camera.position.toArray() as [number, number, number],
      target: this.controls.target.toArray() as [number, number, number],
      maxSurfaceY: this.content.getBounds()?.height ?? 0,
    };
  }

  /** Render one frame now (used by tests/exports; the loop renders continuously). */
  renderNow(): void {
    this.assertAlive();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.imageLoads.cancel();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();
    this.content.dispose();
    this.kenney?.dispose();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
    this.sun.shadow.dispose();
    for (const light of this.lights) light.dispose();
    this.scene.clear();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.dispose();
    // Free the context now instead of waiting for GC (browsers cap live contexts).
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private assertAlive(): void {
    if (this.disposed) throw new DisposedError('This viewer has been disposed.');
  }

  private updateStage(): void {
    const { mode, background, forestFloor, lightScale } = this.content.getOptions();
    const floating = isFloatingMode(mode);
    const forest = mode === 'forest';
    const bounds = floating || forest ? this.content.getBounds() : null;
    if (forest) this.sun.position.set(...FOREST_SUN);
    else this.sun.position.set(-20, 40, 25);
    this.sun.color.set(forest ? '#ffe7bf' : '#ffffff');
    this.sun.intensity = forest ? 2.0 * lightScale : 1.6;
    this.sun.shadow.radius = forest ? 4 : 3;
    this.hemisphere.color.set(forest ? '#e1f2ff' : '#dfefff');
    this.hemisphere.groundColor.set(forest ? '#7b7551' : '#1b2330');
    this.hemisphere.intensity = forest ? 1.12 * lightScale : 0.8;
    this.content.floatingStage.update(bounds, background, this.sun);
    if (forest && !forestFloor) this.content.floatingStage.ground.visible = false;
  }

  private applyBackground(): void {
    const bg = this.content.getOptions().background;
    if (bg === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.scene.background = new Color(bg);
    }
  }

  private resize(): void {
    this.applySize();
    // Keep the initial framing correct when layout settles after setData().
    if (!this.userMovedCamera && this.content.getBounds()) this.resetCamera();
  }

  /** Match the drawing buffer and camera aspect to the container (no re-framing). */
  private applySize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private surfaceSmoothed(): boolean {
    const o = this.content.getOptions();
    return o.smoothing > 0 && RENDERERS[o.mode].capability === 'surface';
  }

  /** Hover is resolved at most once per frame, so notifying on every call is cheap. */
  private setInspected(result: InspectResult | null): void {
    const position = result ? this.content.cellPosition(result.week, result.weekday) : null;
    const wasShown = this.inspected !== null;
    this.inspected = position ? result : null;
    this.marker.visible = !!position;
    if (position) this.marker.position.set(...position);
    if (this.inspected || wasShown) this.onInspect?.(this.inspected);
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return; // touch inspects on tap
    if (e.buttons !== 0) {
      if (this.inspected) this.setInspected(null); // dragging the camera
      return;
    }
    this.pendingHover = { x: e.clientX, y: e.clientY }; // resolved once per frame
  };

  private readonly handlePointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    this.pendingHover = null;
    this.setInspected(null);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || down.id !== e.pointerId || e.pointerType !== 'touch') return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > TAP_SLOP_PX || performance.now() - down.t > TAP_MS) return;
    // Tap: show that day, or hide the card when tapping empty space.
    this.setInspected(this.inspectAt(e.clientX, e.clientY));
  };

  private loop = (): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (this.pendingHover) {
      const { x, y } = this.pendingHover;
      this.pendingHover = null;
      this.setInspected(this.inspectAt(x, y));
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
