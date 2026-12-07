import type { PlantModelSource } from '../plants/procedural';
import type { PlantSpecies } from '../placement/forest';
import { isFloatingMode, surfaceStyle } from '../core/style';
import { FloatingStage } from './FloatingStage';
import { ClampToEdgeWrapping, Group, SRGBColorSpace, Texture, type Intersection } from 'three';
import {
  DEFAULT_LAYOUT,
  DEFAULT_RENDER_OPTIONS,
  GROUND_PLANT_KINDS,
  FOREST_DIMENSION_CONTROLS,
  isForestDimensionValue,
  sameForestDimensions,
  sameForestPalette,
  sanitizeMapping,
  validCustomCuts,
  contributionCuts,
  levelFor,
  sanitizeForestPalette,
  IMAGE_FITS,
  assertLayout,
  assertBackground,
  assertColor,
  assertHeightScale,
  assertSmoothing,
  buildHeightmap,
  computeHeights,
  type ContributionCalendar,
  type Heightmap,
  type LayoutOptions,
  type RenderMode,
  type RenderOptions,
} from '../core';
import { ContributionGeometry } from '../geometry/contributionGeometry';
import type { GridSpacing } from '../geometry/grid';
import { isModeAvailable, RENDERERS, type ModeRenderer, type SceneImage } from '../renderers';

export class ModeUnavailableError extends Error {
  override name = 'ModeUnavailableError';
}

export class DisposedError extends Error {
  override name = 'DisposedError';
}

/** Anything with pixel dimensions that THREE.Texture can upload (e.g. a canvas). */
export interface ImageSourceLike {
  readonly width: number;
  readonly height: number;
}

/** An image to show in Image mode: `source` is the picture plus `pad` px of padding per side. */
export interface ImageInput {
  source: ImageSourceLike;
  width: number;
  height: number;
  pad: number;
}

export interface SceneBounds {
  width: number;
  depth: number;
  height: number;
  minY?: number;
}

/**
 * The data-dependent part of the 3D scene, with no WebGL/DOM dependency so its
 * lifecycle can be unit-tested in Node.
 *
 * Ownership contract:
 *  - Owns the shared ContributionGeometry. Disposed only when new data replaces
 *    it (after the new data validated) or on dispose(). Never on a mode switch.
 *  - Owns the active ModeRenderer. On a mode switch the old renderer's object is
 *    removed from `root` and the renderer disposes its own materials/textures.
 *  - Owns the user's image texture. It survives mode switches and data changes;
 *    disposed only when replaced/cleared by setImage() or on dispose().
 *    Renderers only reference it.
 *  - Owns the layout (grid spacing). A layout change rebuilds the shared
 *    geometry (the old one is disposed after the new one is built) and the
 *    active renderer; data, heights, UVs and the user's image are unchanged.
 *  - All inputs are validated before any state changes, so a rejected call
 *    leaves the previous scene intact.
 */
export class ContributionScene {
  /** Add this to a THREE.Scene. Holds at most one child: the active mode object. */
  readonly root = new Group();

  readonly floatingStage = new FloatingStage();

  private plantSources?: Record<PlantSpecies, PlantModelSource>;
  private options: RenderOptions;
  private map: Heightmap | null = null;
  private levelCuts = contributionCuts([], DEFAULT_RENDER_OPTIONS.mapping);
  private heights: Float32Array | null = null;
  private geometry: ContributionGeometry | null = null;
  private active: ModeRenderer | null = null;
  private image: SceneImage | null = null;
  private layout: LayoutOptions;
  private disposed = false;

  constructor(options: Partial<RenderOptions> = {}, layout: LayoutOptions = DEFAULT_LAYOUT) {
    const merged = { ...DEFAULT_RENDER_OPTIONS, ...options };
    ContributionScene.check(merged);
    assertLayout(layout);
    this.options = { ...merged, forest: { ...merged.forest }, forestPalette: sanitizeForestPalette(merged.forestPalette), mapping: sanitizeMapping(merged.mapping) };
    this.layout = { ...layout };
    this.root.name = 'jandikit-root';
  }

  private static check(options: RenderOptions): void {
    if (!options.mapping || !['adaptive', 'absolute', 'custom'].includes(options.mapping.mode)
      || (options.mapping.mode === 'custom' && !validCustomCuts(options.mapping.cuts))) throw new RangeError('Invalid contribution mapping.');
    if (!Number.isSafeInteger(options.seed) || options.seed < 0 || options.seed > 0xffffffff
      || !Number.isFinite(options.growthHalf) || options.growthHalf < 0.01 || options.growthHalf > 500
      || typeof options.forestFloor !== 'boolean' || !Number.isFinite(options.lightScale)
      || options.lightScale < 0.25 || options.lightScale > 2) throw new RangeError('Invalid Forest growth, seed, or lighting.');

    for (const { key } of FOREST_DIMENSION_CONTROLS) {
      if (!isForestDimensionValue(key, options.forest?.[key])) throw new RangeError(`Invalid forest setting: ${key}.`);
    }
    if (options.expression !== 'data' && options.expression !== 'art') throw new RangeError('Invalid surface expression.');
    if (!Number.isFinite(options.styleStrength) || options.styleStrength < 0 || options.styleStrength > 1) {
      throw new RangeError('Style strength must be between 0 and 1.');
    }
    assertHeightScale(options.heightScale);
    assertSmoothing(options.smoothing);
    assertColor(options.color);
    assertColor(options.soilColor, 'Soil color');
    assertColor(options.treeLeafTint, 'Tree foliage tint');
    assertColor(options.treeBarkTint, 'Tree bark tint');
    for (const kind of GROUND_PLANT_KINDS) {
      const appearance = options.groundPlantAppearance?.[kind];
      if (!appearance || !Number.isFinite(appearance.roughness) || appearance.roughness < 0.15 || appearance.roughness > 1) {
        throw new RangeError(`Invalid ${kind} roughness.`);
      }
      assertColor(appearance.tint, `${kind} tint`);
    }
    if (!Number.isFinite(options.treeRoughness) || options.treeRoughness < 0.15 || options.treeRoughness > 1) {
      throw new RangeError('Tree roughness must be between 0.15 and 1.');
    }
    if (options.plantFinish !== null && (!Number.isFinite(options.plantFinish) || options.plantFinish < 0.15 || options.plantFinish > 1)) {
      throw new RangeError('Plant finish must be between 0.15 and 1.');
    }
    assertBackground(options.background);
    if (!IMAGE_FITS.includes(options.imageFit)) {
      throw new RangeError(`imageFit must be one of ${IMAGE_FITS.join(', ')}, got ${String(options.imageFit)}`);
    }
    if (!isModeAvailable(options.mode)) {
      throw new ModeUnavailableError(`Render mode "${options.mode}" is not implemented yet.`);
    }
  }

  setData(calendar: ContributionCalendar): void {
    this.assertAlive();
    // Validate and build everything first; only then swap.
    const map = buildHeightmap(calendar);
    const heights = computeHeights(map, this.options.heightScale);
    const geometry = new ContributionGeometry(map, heights, this.options.smoothing, this.spacing, surfaceStyle(this.options)?.sample);

    this.unmountMode();
    this.geometry?.dispose();
    this.map = map;
    this.levelCuts = contributionCuts(map.counts, this.options.mapping);
    this.heights = heights;
    this.geometry = geometry;
    this.mountMode();
  }

  /**
   * Changes week/day spacing. Rebuilds the geometry for the current data (if any)
   * and the active renderer. Returns true if anything was rebuilt.
   */
  setLayout(layout: LayoutOptions): boolean {
    this.assertAlive();
    assertLayout(layout);
    if (layout.weekSpacing === this.layout.weekSpacing && layout.daySpacing === this.layout.daySpacing) return false;
    this.layout = { ...layout };
    if (!this.map || !this.heights) return false;
    const geometry = new ContributionGeometry(this.map, this.heights, this.options.smoothing, this.spacing, surfaceStyle(this.options)?.sample);
    this.unmountMode();
    this.geometry?.dispose();
    this.geometry = geometry;
    this.mountMode();
    return true;
  }

  getLayout(): Readonly<LayoutOptions> {
    return this.layout;
  }

  /** Grid spacing for the current layout (x = week, z = weekday). */
  get spacing(): GridSpacing {
    return { x: this.layout.weekSpacing, z: this.layout.daySpacing };
  }

  setOptions(next: Partial<RenderOptions>): void {
    this.assertAlive();
    const prev = this.options;
    const merged: RenderOptions = { ...prev, ...next };
    ContributionScene.check(merged);
    this.options = { ...merged, forest: { ...merged.forest }, forestPalette: sanitizeForestPalette(merged.forestPalette), mapping: sanitizeMapping(merged.mapping) };

    if (merged.heightScale !== prev.heightScale && this.map && this.geometry && this.heights) {
      computeHeights(this.map, merged.heightScale, this.heights);
      this.geometry.setHeights(this.heights);
    }
    // Enabling or disabling dense sampling replaces the surface geometry.
    // A renderer still holding the old one must be rebuilt.
    const styleChanged = merged.mode !== prev.mode || merged.expression !== prev.expression
      || merged.styleStrength !== prev.styleStrength;
    const surfaceReplaced = styleChanged
      ? this.geometry?.setSmoothing(merged.smoothing, surfaceStyle(merged)?.sample ?? null)
      : this.geometry?.setSmoothing(merged.smoothing);
    const mappingChanged = prev.mapping.mode !== this.options.mapping.mode
      || prev.mapping.cuts.some((cut, i) => cut !== this.options.mapping.cuts[i]);
    if (mappingChanged && this.map) this.levelCuts = contributionCuts(this.map.counts, this.options.mapping);
    const forestChanged = merged.mode === 'forest' && (
      mappingChanged || prev.growthHalf !== merged.growthHalf || prev.seed !== merged.seed || prev.soilColor !== merged.soilColor ||
      !sameForestDimensions(merged.forest, prev.forest) || !sameForestPalette(this.options.forestPalette, prev.forestPalette)
    );
    if (merged.mode !== prev.mode || forestChanged || (surfaceReplaced && this.usesSurface())) {
      this.unmountMode();
      this.mountMode();
    } else {
      this.active?.update(merged);
      this.positionMode();
    }
  }

  /**
   * Sets (or clears, with null) the user's image. The previous image texture is
   * disposed. If Image mode is active it is rebuilt to show the new image.
   */
  setImage(input: ImageInput | null): void {
    this.assertAlive();
    let next: SceneImage | null = null;
    if (input) {
      const { source, width, height, pad } = input;
      const padOk = Number.isInteger(pad) && pad >= 0;
      if (!(width > 0 && height > 0) || !padOk || source.width !== width + 2 * pad || source.height !== height + 2 * pad) {
        throw new RangeError('The image has no pixels or its padding does not match its size.');
      }
      const texture = new Texture(source);
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = ClampToEdgeWrapping;
      texture.wrapT = ClampToEdgeWrapping;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      next = { texture, width, height, pad };
    }
    const remount = this.active?.mode === 'image';
    if (remount) this.unmountMode();
    this.image?.texture.dispose();
    this.image = next;
    if (remount) this.mountMode();
  }

  setPlantSources(sources?: Record<PlantSpecies, PlantModelSource>): void {
    this.assertAlive();
    if (this.plantSources === sources) return;
    this.plantSources = sources;
    if (this.mode === 'forest') {
      this.unmountMode();
      this.mountMode();
    }
  }

  get imageTexture(): Texture | null {
    return this.image?.texture ?? null;
  }

  getOptions(): Readonly<RenderOptions> {
    return this.options;
  }

  get mode(): RenderMode | null {
    return this.active?.mode ?? null;
  }

  get heightmap(): Heightmap | null {
    return this.map;
  }

  /**
   * World position of a real observed day at its ORIGINAL height (never the
   * smoothed or styled surface height), plus the mode lift. Missing cells return null.
   */
  cellPosition(week: number, weekday: number): [number, number, number] | null {
    const map = this.map;
    if (!map || !this.geometry) return null;
    if (week < 0 || week >= map.weeks || weekday < 0 || weekday >= map.days) return null;
    const i = week * map.days + weekday;
    if (!map.observed[i]) return null;
    if (this.active?.cellPosition) return this.active.cellPosition(week, weekday);
    const pos = this.geometry.edges.getAttribute('position');
    return [pos.getX(i), pos.getY(i) + this.surfaceOffset, pos.getZ(i)];
  }

  get contributionGeometry(): ContributionGeometry | null {
    return this.geometry;
  }

  get surfaceOffset(): number {
    if (!isFloatingMode(this.options.mode)) return 0;
    return 0.95 + (surfaceStyle(this.options)?.amplitude ?? 0);
  }

  /** Extents of the data (height = current max surface Y). */
  getBounds(): SceneBounds | null {
    if (!this.geometry) return null;
    if (this.active?.bounds) return this.active.bounds;
    return {
      width: this.geometry.layout.width,
      depth: this.geometry.layout.depth,
      height: (this.geometry.surface.boundingBox?.max.y ?? 0) + this.surfaceOffset,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.floatingStage.dispose();
    this.unmountMode();
    this.geometry?.dispose();
    this.geometry = null;
    this.image?.texture.dispose();
    this.image = null;
    this.map = null;
    this.heights = null;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  contributionLevel(count: number) { return levelFor(count, this.levelCuts); }

  resolveGroundHit(hit: Intersection) {
    return this.active?.resolveGroundHit?.(hit) ?? null;
  }

  resolvePlantHit(hit: Intersection) {
    return this.active?.resolveHit?.(hit) ?? null;
  }

  private usesSurface(): boolean {
    return this.mode !== null && RENDERERS[this.mode].capability === 'surface';
  }

  private mountMode(): void {
    if (!this.geometry) return;
    const factory = RENDERERS[this.options.mode].create;
    this.active = factory({ geometry: this.geometry, options: this.options, image: this.image, plantSources: this.plantSources });
    this.positionMode();
    this.root.add(this.active.object);
  }

  private positionMode(): void {
    if (!this.active) return;
    this.active.object.position.y = this.surfaceOffset;
    this.active.object.castShadow = isFloatingMode(this.active.mode);
    this.active.object.updateMatrixWorld(true);
  }

  private unmountMode(): void {
    if (!this.active) return;
    this.root.remove(this.active.object);
    this.active.dispose(); // materials/textures only — never the shared geometry
    this.active = null;
  }

  private assertAlive(): void {
    if (this.disposed) throw new DisposedError('This scene has been disposed.');
  }
}
