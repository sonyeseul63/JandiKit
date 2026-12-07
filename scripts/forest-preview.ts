/** Offline comparison using the actual scene meshes and the browser's fixed camera presets. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { encodeGif } from '../src/exporter/gif';
import { defaultSettings } from '../src/studio/settings';
import { DEFAULT_DESIGN_OUTPUT, parseRenderDesign, type RenderDesign } from '../src/studio/design';
import { parseCalendarJson } from '../src/providers/published';
import { deflateSync, crc32 } from 'node:zlib';
import { Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Vector3, type Camera } from 'three';
import { ABSOLUTE_CUTS, FOREST_BANDS, contributionCuts, contributionGrowth, levelFor, FOREST_PALETTE_PRESETS, FOREST_DIMENSION_PRESETS, FOREST_LINEUP_ROWS, PLANT_CATALOG } from '../src/core';
import { loadGltfPlantSet } from '../src/plants/gltf';
import { PLANT_MODELS } from '../src/plants/procedural';
import { loadSamplePreset } from '../src/providers/mock';
import { ContributionScene } from '../src/viewer/ContributionScene';
import { comparisonCamera, forestAnimationCameras, FOREST_SUN } from '../src/viewer/forestCamera';

type RGB = [number, number, number];
type Triangle = { points: [Vector3, Vector3, Vector3]; color: RGB; cast: boolean; receive: boolean };
const sun = new Vector3(...FOREST_SUN).normalize();
const diffuse = new Color();
const instanceTint = new Color();
const pointTint = new Color();

function unpack(scene: ContributionScene) {
  const triangles: Triangle[] = [];
  const matrix = new Matrix4();
  let batches = 0;
  scene.root.updateMatrixWorld(true);
  scene.root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const instanced = mesh instanceof InstancedMesh;
    const material = mesh.material;
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color');
    const indices = geometry.getIndex();
    const count = indices?.count ?? positions.count;
    batches++;
    for (let i = 0; i < (instanced ? mesh.count : 1); i++) {
      matrix.identity();
      instanceTint.setRGB(1, 1, 1);
      if (instanced) {
        mesh.getMatrixAt(i, matrix);
        if (mesh.instanceColor) mesh.getColorAt(i, instanceTint);
      }
      matrix.premultiply(mesh.matrixWorld);
      for (let j = 0; j < count; j += 3) {
        diffuse.setRGB(0, 0, 0);
        const vertex = (n: number) => {
          const index = indices?.getX(j + n) ?? (j + n);
          pointTint.copy(material.color);
          if (colors) pointTint.multiply(new Color().fromBufferAttribute(colors, index));
          pointTint.multiply(instanceTint);
          diffuse.r += pointTint.r / 3; diffuse.g += pointTint.g / 3; diffuse.b += pointTint.b / 3;
          return new Vector3().fromBufferAttribute(positions, index).applyMatrix4(matrix);
        };
        const points: Triangle['points'] = [vertex(0), vertex(1), vertex(2)];
        triangles.push({ points, color: [diffuse.r, diffuse.g, diffuse.b], cast: mesh.castShadow, receive: mesh.receiveShadow });
      }
    }
  });
  return { triangles, batches };
}

type Projected = [number, number, number];
function project(point: Vector3, camera: Camera, width: number, height: number): Projected {
  const ndc = point.clone().project(camera);
  return [(ndc.x * 0.5 + 0.5) * width, (0.5 - ndc.y * 0.5) * height, ndc.z];
}

function raster(
  points: Triangle['points'], camera: Camera, width: number, height: number, depth: Float32Array,
  pixel?: (index: number, a: number, b: number, c: number) => void,
) {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = points.map((point) => project(point, camera, width, height)) as [Projected, Projected, Projected];
  if (Math.abs(az) > 1 || Math.abs(bz) > 1 || Math.abs(cz) > 1) return;
  const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(area) < 1e-10) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / area;
    const v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / area;
    const w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const z = u * az + v * bz + w * cz;
    const i = y * width + x;
    if (z >= depth[i]! - 2e-7) continue;
    depth[i] = z;
    pixel?.(i, u, v, w);
  }
}

function renderPixels(triangles: Triangle[], camera: Camera, width: number, height: number, radius: number, transparent: boolean) {
  const pixels = Buffer.alloc(width * height * 4);
  if (!transparent) for (let i = 0; i < pixels.length; i += 4) pixels.set([13, 17, 23, 255], i);
  const depth = new Float32Array(width * height).fill(Infinity);
  const shadowSize = 768;
  const shadowDepth = new Float32Array(shadowSize ** 2).fill(Infinity);
  const shadow = new OrthographicCamera(-radius, radius, radius, -radius, 0.1, radius * 4);
  shadow.position.copy(sun).multiplyScalar(radius * 2);
  shadow.lookAt(0, 0, 0);
  shadow.updateMatrixWorld();
  for (const triangle of triangles) {
    if (triangle.cast) raster(triangle.points, shadow, shadowSize, shadowSize, shadowDepth);
  }
  for (const { points, color, receive } of triangles) {
    const [a, b, c] = points;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (normal.dot(camera.position.clone().sub(a)) < 0) normal.negate();
    const light = Math.max(0, normal.dot(sun));
    const shadowPoints = receive ? points.map((point) => project(point, shadow, shadowSize, shadowSize)) : [];
    const lit = encodeColor(color, 0.62 + light * 0.87);
    const shaded = encodeColor(color, 0.62 + light * 0.26);
    raster(points, camera, width, height, depth, (index, u, v, w) => {
      let shade = 0;
      if (receive) {
        const [sa, sb, sc] = shadowPoints as [Projected, Projected, Projected];
        const x = Math.floor(sa[0] * u + sb[0] * v + sc[0] * w);
        const y = Math.floor(sa[1] * u + sb[1] * v + sc[1] * w);
        const z = sa[2] * u + sb[2] * v + sc[2] * w;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          if (z - 0.0035 > (shadowDepth[(y + dy) * shadowSize + x + dx] ?? Infinity)) shade += 0.2;
        }
      }
      for (let channel = 0; channel < 3; channel++) {
        pixels[index * 4 + channel] = Math.round(lit[channel]! * (1 - shade) + shaded[channel]! * shade);
      }
      pixels[index * 4 + 3] = 255;
    });
  }
  return pixels;
}

function render(triangles: Triangle[], camera: Camera, width: number, height: number, radius: number) {
  return png(renderPixels(triangles, camera, width, height, radius, false), width, height);
}

function encodeColor(color: RGB, intensity: number) {
  return new Color(color[0] * intensity, color[1] * intensity, color[2] * intensity).convertLinearToSRGB()
    .toArray().map((channel) => Math.min(255, Math.max(0, channel * 255)));
}

function png(pixels: Buffer, width: number, height: number) {
  function chunk(tag: string, content: Buffer) {
    const output = Buffer.alloc(12 + content.length);
    output.writeUInt32BE(content.length);
    output.write(tag, 4, 'ascii');
    content.copy(output, 8);
    output.writeUInt32BE(crc32(output.subarray(4, 8 + content.length)), 8 + content.length);
    return output;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(scanlines, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function renderLineup(set: Awaited<ReturnType<typeof loadGltfPlantSet>>) {
  for (const [source, models] of [['kenney', set.sources], ['procedural', PLANT_MODELS]] as const) {
    for (const [rowIndex, row] of FOREST_LINEUP_ROWS.entries()) {
      const scene = new ContributionScene({ mode: 'forest' });
      const plantMaterial = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
      const padMaterial = new MeshStandardMaterial({ color: '#8c805f' });
      try {
        row.forEach(({ species, band }, i) => {
          const profile = FOREST_BANDS.find((candidate) => candidate.species === band)!;
          const x = (i - 2) * 1.35;
          const height = (profile.low + profile.high) / 2;
          const width = (profile.crown[0] + profile.crown[1]) / 2;
          for (const part of models[species].build(0)) {
            const plant = new Mesh(part.geometry, plantMaterial);
            const span = width / (2 * PLANT_CATALOG[species].radius);
            plant.position.x = x;
            plant.scale.set(span, height, span);
            plant.rotation.y = 0.54;
            plant.castShadow = true;
            scene.root.add(plant);
          }
          const pad = new Mesh(new PlaneGeometry(1.20, 1.05), padMaterial);
          pad.rotation.x = -Math.PI / 2;
          pad.position.set(x, -0.012, 0);
          pad.receiveShadow = true;
          scene.root.add(pad);
        });
        const camera = new OrthographicCamera(-3.375, 3.375, 1.05, -1.05, 0.1, 60);
        camera.position.set(0, 2.65, 8);
        camera.lookAt(0, 0.58, 0);
        camera.updateMatrixWorld();
        await writeFile(`docs/images/forest-catalog-${source}-${rowIndex + 1}.png`,
          render(unpack(scene).triangles, camera, 1350, 420, 4.5));
      } finally {
        scene.root.traverse((obj) => { if (obj instanceof Mesh) obj.geometry.dispose(); });
        plantMaterial.dispose();
        padMaterial.dispose();
        scene.dispose();
      }
    }
  }
}

// The checked-in before images were captured with the previous renderer.
const dimensionsReview = process.argv.includes('--proportions');
const output = dimensionsReview ? 'docs/images/forest-proportions' : 'docs/images/forest-influence';

const set = await loadGltfPlantSet(async (file) => {
  const bytes = await readFile(`public/models/kenney-nature/${file}`);
  return Uint8Array.from(bytes).buffer;
});
try {
  if (process.argv.includes('--policy')) await renderPolicy();
  else if (process.argv.includes('--lineup')) await renderLineup(set);
  else await renderComparison();
} finally {
  set.dispose();
}

async function renderComparison() {
  await mkdir(output, { recursive: true });
  const measurements = [];
  const presets = dimensionsReview
    ? Object.entries(FOREST_DIMENSION_PRESETS)
    : [['after', FOREST_DIMENSION_PRESETS.existing]] as const;
  const samples = dimensionsReview ? ['forest-review', 'low', 'high'] as const : ['low', 'high'] as const;
  for (const sample of samples) for (const [preset, forest] of presets) {
    const scene = new ContributionScene({ mode: 'forest', forest }, { weekSpacing: 0.4, daySpacing: 1 });
    try {
      const calendar = loadSamplePreset(sample);
      const start = performance.now();
      scene.setPlantSources(set.sources);
      scene.setData(calendar);
      const sceneBuildMs = performance.now() - start;
      const bounds = scene.getBounds()!;
      const { triangles, batches } = unpack(scene);
      measurements.push({ sample, preset, meshBatches: batches, submittedVertices: triangles.length * 3, sceneBuildMs });
      for (const [kind, width, height] of [['close', 1200, 630], ['readme', 1280, 400], ['overview', 1200, 720]] as const) {
        if (dimensionsReview && sample !== 'forest-review' && kind === 'readme') continue;
        const { camera } = comparisonCamera(bounds, kind, width, height);
        const radius = Math.hypot(bounds.width / 2, bounds.depth / 2, bounds.height) + 1;
        await writeFile(`${output}/${sample}-${preset}-${kind}.png`, render(triangles, camera, width, height, radius));
      }
    } finally {
      scene.dispose();
    }
  }
  console.log(JSON.stringify({ assetBytes: set.byteLength, localReadAndParseMs: set.loadMs, measurements }, null, 2));
}

async function renderPolicy() {
  const dir = 'artifacts.local/forest-policy';
  await mkdir(dir, { recursive: true });
  const rawSnapshot = await readFile(process.env.JANDIKIT_CALENDAR ?? 'public/data/contributions.json', 'utf8');
  const calendar = parseCalendarJson(JSON.parse(rawSnapshot));
  const settings = defaultSettings();
  settings.options.mode = 'forest';
  settings.options.mapping = { mode: 'adaptive', cuts: ABSOLUTE_CUTS };
  settings.options.forest = FOREST_DIMENSION_PRESETS.compact;
  settings.options.forestPalette = FOREST_PALETTE_PRESETS.mixed;
  settings.layout = { weekSpacing: 0.65, daySpacing: 1 };
  const design: RenderDesign = {
    schemaVersion: 1, rendererVersion: 'forest-policy-v1', growthVersion: 'soft-v1',
    studio: settings, forestModel: 'kenney', camera: null, output: { ...DEFAULT_DESIGN_OUTPUT },
  };
  const counts = calendar.weeks.flatMap((week) => week.map((day) => day?.count ?? 0));
  const cuts = contributionCuts(counts, settings.options.mapping);
  const metrics: Record<string, unknown> = {
    source: calendar.source, account: calendar.username ?? null, from: calendar.from, to: calendar.to,
    snapshotGeneratedAt: calendar.generatedAt ?? null, snapshotSha256: createHash('sha256').update(rawSnapshot).digest('hex'), adaptiveCuts: cuts,
    levelTotals: [0, 1, 2, 3, 4].map((n) => calendar.weeks.flat().filter((day) => day && levelFor(day.count, cuts) === n).length),
    sampleMappings: Object.fromEntries((['zero', 'low', 'year', 'high', 'extreme'] as const).map((sample) => {
      const values = loadSamplePreset(sample).weeks.flat().filter((day) => day !== null).map((day) => day!.count);
      const thresholds = contributionCuts(values, settings.options.mapping);
      return [sample, { cuts: thresholds, totals: [0, 1, 2, 3, 4].map((level) => values.filter((count) => levelFor(count, thresholds) === level).length) }];
    })),
    growth: [0, 1, 3, 4, 9, 10, 19, 20, 40, 80, 100, 200, 500].map((count) => ({ count, ...contributionGrowth(count) })),
  };
  const openScene = (config: RenderDesign) => {
    const scene = new ContributionScene(config.studio.options, config.studio.layout);
    if (config.forestModel === 'kenney') scene.setPlantSources(set.sources);
    scene.setData(calendar);
    return scene;
  };
  const scene = openScene(design);
  try {
    const bounds = scene.getBounds()!;
    const web = comparisonCamera(bounds, 'overview', 1280, 720);
    design.camera = { position: web.camera.position.toArray(), target: web.target.toArray() };
    await writeFile(`${dir}/design.json`, JSON.stringify(design, null, 2));
    const { triangles, batches } = unpack(scene);
    const radius = Math.hypot(bounds.width / 2, bounds.depth / 2, bounds.height) + 1;
    metrics.meshBatches = batches;
    metrics.submittedVertices = triangles.length * 3;
    const pngs = [];
    let chosen: Buffer | undefined;
    for (const height of [400, 500, 600]) {
      const width = 1200;
      const { camera } = comparisonCamera(bounds, 'readme', width, height);
      const pixels = renderPixels(triangles, camera, width, height, radius, true);
      const encoded = png(pixels, width, height);
      if (height === DEFAULT_DESIGN_OUTPUT.height) chosen = encoded;
      await writeFile(`${dir}/forest-${width}x${height}.png`, encoded);
      let left = width, right = 0, top = height, bottom = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (!pixels[(y * width + x) * 4 + 3]) continue;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      pngs.push({ width, height, bytes: encoded.length, visibleBounds: [left, top, right, bottom] });
      for (const [theme, color] of [['light', [255, 255, 255]], ['dark', [13, 17, 23]]] as const) {
        const preview = Buffer.from(pixels);
        for (let i = 0; i < preview.length; i += 4) if (!preview[i + 3]) preview.set([...color, 255], i);
        await writeFile(`${dir}/${theme}-${width}x${height}.png`, png(preview, width, height));
      }
    }
    metrics.pngs = pngs;
    const restored = openScene(parseRenderDesign(JSON.parse(await readFile(`${dir}/design.json`, 'utf8'))));
    try {
      const restoredBounds = restored.getBounds()!;
      const { camera } = comparisonCamera(restoredBounds, 'readme', 1200, DEFAULT_DESIGN_OUTPUT.height);
      const repeated = png(renderPixels(unpack(restored).triangles, camera, 1200, DEFAULT_DESIGN_OUTPUT.height, radius, true), 1200, DEFAULT_DESIGN_OUTPUT.height);
      if (!chosen?.equals(repeated)) throw new Error('Restored design output did not match.');
      metrics.repeatSha256 = createHash('sha256').update(repeated).digest('hex');
    } finally {
      restored.dispose();
    }

    const gifs = [];
    for (const motion of ['orbit', 'swing'] as const) {
      const width = 640, height = 267, frames = 48, fps = 12;
      const cameras = forestAnimationCameras(bounds, motion, frames, width, height);
      const encoded = encodeGif(cameras.map((camera) => renderPixels(triangles, camera, width, height, radius, true)), width, height, fps);
      await writeFile(`${dir}/forest-${motion}.gif`, encoded);
      gifs.push({ motion, width, height, frames, fps, bytes: encoded.length });
    }
    metrics.gifs = gifs;
    await writeFile(`${dir}/report.json`, JSON.stringify(metrics, null, 2));
    console.log(JSON.stringify(metrics, null, 2));
  } finally {
    scene.dispose();
  }
}
