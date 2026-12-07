import { describe, expect, it } from 'vitest';
import { Box3, DirectionalLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { ABSOLUTE_CUTS, contributionGrowth, buildHeightmap, FOREST_DIMENSION_PRESETS, FOREST_PALETTE_PRESETS, PLANT_CATALOG, sanitizeForestPalette, type PlantSpecies, type ForestDimensions } from '../src/core';
import { cellX, cellZ } from '../src/geometry/grid';
import { FOREST_BANDS, PLANT_VARIANTS, placeForest as place, vegetationForCount } from '../src/placement/forest';
import { makeForestInfluence } from '../src/placement/forestInfluence';
import { PLANT_MODELS } from '../src/plants/procedural';
import { loadSamplePreset } from '../src/providers/mock';
import { terrainY } from '../src/renderers/forestTerrain';
import { ContributionScene } from '../src/viewer/ContributionScene';

const absolute = { mode: 'absolute', cuts: ABSOLUTE_CUTS } as const;
const placeForest = (...args: [Parameters<typeof place>[0], Parameters<typeof place>[1], number?,
  Parameters<typeof place>[3]?, Parameters<typeof place>[4]?]) =>
  place(args[0], args[1], args[2], args[3], args[4], absolute);

describe('forest placement', () => {
  it('creates one reproducible plant per active day and omits zero and missing days', () => {
    const map = buildHeightmap(loadSamplePreset('missing'));
    const spacing = { x: 1, z: 1 };
    const plants = placeForest(map, spacing);
    expect(plants).toEqual(placeForest(map, spacing));
    expect(plants).toHaveLength(map.counts.filter((count, i) => count > 0 && map.observed[i] === 1).length);
    expect(new Set(plants.map((plant) => plant.date)).size).toBe(plants.length);
    expect(placeForest(buildHeightmap(loadSamplePreset('zero')), spacing)).toEqual([]);
  });

  it('anchors plants to the real grid, preserves heights and allows canopies to cross cell boundaries', () => {
    const map = buildHeightmap(loadSamplePreset('high'));
    const original = placeForest(map, { x: 1, z: 1 });
    const spacing = { x: 0.25, z: 2 };
    const compact = placeForest(map, spacing);
    expect(compact.map((plant) => plant.plantHeight)).toEqual(original.map((plant) => plant.plantHeight));
    expect(compact.some((plant) => plant.canopyWidth > spacing.x)).toBe(true);
    expect(compact.some((plant, i) => plant.canopyWidth < original[i]!.canopyWidth)).toBe(true);
    for (const plant of compact) {
      expect(plant.x).toBe(cellX(plant.week, map.weeks, spacing));
      expect(plant.z).toBe(cellZ(plant.weekday, map.days, spacing));
    }
    expect(vegetationForCount(1000)?.plantHeight).toBeGreaterThan(contributionGrowth(40).height);
    expect(vegetationForCount(1000)).toMatchObject({ plantSpecies: 'pine' });
  });

  it('filters palette entries by range and picks each enabled model reproducibly by date', () => {
    const palette = sanitizeForestPalette({
      grass: ['wildflower', 'wildflower', 'pine'], fern: ['shrub', 'sapling'], birch: [], pine: ['unknown'],
    });
    expect(palette).toEqual({ grass: ['grass'], fern: ['shrub', 'sapling'], birch: ['birch'], pine: ['pine'] });

    const map = buildHeightmap(loadSamplePreset('forest-review'));
    const spacing = { x: 0.4, z: 1 };
    const place = (x: number) => placeForest(map, { ...spacing, x }, undefined, undefined, FOREST_PALETTE_PRESETS.mixed);
    const plants = place(0.4);
    expect(plants.map((p) => p.plantSpecies)).toEqual(place(0.7).map((p) => p.plantSpecies));
    expect(plants.some((p) => p.plantSpecies === 'shrub')).toBe(true);
    expect(plants.some((p) => p.plantSpecies === 'sapling')).toBe(true);
    for (const plant of plants) {
      const band = FOREST_BANDS.find(({ label }) => label === plant.band)!;
      expect(FOREST_PALETTE_PRESETS.mixed[band.species]).toContain(plant.plantSpecies);
      expect(plant.plantHeight).toBeCloseTo(contributionGrowth(plant.count).height);
    }
  });

  it('uses the selected 4–6 plant and always renders Sapling at 7–9 in Absolute', () => {
    const calendar = loadSamplePreset('zero');
    const days = calendar.weeks[25]!;
    [4, 6, 7, 9].forEach((count, i) => { days[i + 1]!.count = count; });
    const map = buildHeightmap(calendar);
    const spacing = { x: 1, z: 1 };
    const original = placeForest(map, spacing);
    expect(original.map((p) => p.plantSpecies)).toEqual(['fern', 'fern', 'sapling', 'sapling']);
    const palette = { ...FOREST_PALETTE_PRESETS.original, fern: ['shrub'] as const };
    expect(placeForest(map, spacing, undefined, undefined, palette).map((p) => p.plantSpecies))
      .toEqual(['shrub', 'shrub', 'sapling', 'sapling']);
    const custom = place(map, spacing, undefined, undefined, palette, { mode: 'custom', cuts: [3, 9, 19] });
    expect(custom.map((p) => p.plantSpecies)).toEqual(['shrub', 'shrub', 'shrub', 'shrub']);
  });

  it('keeps an isolated crown unchanged and only eases a crowded crown', () => {
    const calendar = loadSamplePreset('zero');
    calendar.weeks[25]![3]!.count = 35;
    const map = buildHeightmap(calendar);
    const spread = placeForest(map, { x: 1, z: 1 })[0]!;
    expect(placeForest(map, { x: 0.25, z: 1 })[0]!.canopyWidth).toBe(spread.canopyWidth);
    calendar.weeks[26]![3]!.count = 35;
    const [a] = placeForest(buildHeightmap(calendar), { x: 0.25, z: 1 });
    expect(a!.canopyWidth / spread.canopyWidth).toBeCloseTo(0.78);
    expect(a!.plantHeight).toBe(spread.plantHeight);
  });

  it('keeps spacing, growth, canopy and the influence controls independent for an isolated tree', () => {
    const calendar = loadSamplePreset('zero');
    calendar.weeks[15]![3]!.count = 25;
    const map = buildHeightmap(calendar);
    const layout = { x: 0.4, z: 1 };
    const existing = FOREST_DIMENSION_PRESETS.existing;
    const get = (options: Partial<ForestDimensions> = {}) =>
      placeForest(map, layout, undefined, { ...existing, ...options })[0]!;
    const baseline = get();
    const compact = get({ cellSpacing: 0.55 });
    expect(compact.x).toBeCloseTo(baseline.x * 0.55);
    expect(compact).toMatchObject({ plantHeight: baseline.plantHeight, canopyWidth: baseline.canopyWidth });
    expect(get({ plantScale: 1.65 }).plantHeight).toBeCloseTo(baseline.plantHeight * 1.65);
    const wide = get({ canopyScale: 1.25 });
    expect(wide.canopyWidth).toBeCloseTo(baseline.canopyWidth * 1.25);
    expect(wide.plantHeight).toBe(baseline.plantHeight);
    expect(get({ influenceRadius: 1.35 }).influenceRadius).toBeCloseTo(baseline.influenceRadius * 1.35);
    const cover = get({ grassDensity: 1.75 });
    expect(cover.grassDensity).toBe(baseline.grassDensity);
    expect(cover).toMatchObject({ date: baseline.date, count: baseline.count, influenceRadius: baseline.influenceRadius });
  });

  it('preserves the silhouettes of neighbouring 24- and 30-count trees in Dense Forest', () => {
    const calendar = loadSamplePreset('zero');
    calendar.weeks[25]![3]!.count = 24;
    calendar.weeks[26]![3]!.count = 30;
    const map = buildHeightmap(calendar);
    const spacing = { x: 0.4, z: 1 };
    const [a, b] = placeForest(map, spacing, undefined, FOREST_DIMENSION_PRESETS.dense);
    const step = spacing.x * FOREST_DIMENSION_PRESETS.dense.cellSpacing;
    expect(b!.x - a!.x).toBeCloseTo(step);
    expect([a!.count, b!.count]).toEqual([24, 30]);
    for (const tree of [a!, b!]) {
      expect(tree.canopyWidth / tree.canopyDepth).toBeCloseTo(0.78);
      expect(tree.canopyWidth).toBeGreaterThan(step);
      expect(tree.plantHeight).toBeCloseTo(vegetationForCount(tree.count)!.plantHeight * FOREST_DIMENSION_PRESETS.dense.plantScale);
    }
  });

  it('blends influence across anchors and leaves bare ground where no plant reaches', () => {
    const calendar = loadSamplePreset('zero');
    calendar.weeks[25]![3]!.count = 29;
    calendar.weeks[26]![3]!.count = 13;
    const plants = placeForest(buildHeightmap(calendar), { x: 1, z: 1 });
    const influence = makeForestInfluence(plants);
    const x = (plants[0]!.x + plants[1]!.x) / 2;
    const z = plants[0]!.z;
    expect(influence(x, z).groundGreenness).toBeGreaterThan(makeForestInfluence(plants.slice(0, 1))(x, z).groundGreenness);
    expect(influence(x - 0.001, z).grassDensity).toBeCloseTo(influence(x + 0.001, z).grassDensity, 2);
    expect(influence(x + 10, z)).toEqual({ groundGreenness: 0, grassDensity: 0 });
    expect(makeForestInfluence([])(x, z)).toEqual({ groundGreenness: 0, grassDensity: 0 });
  });
});

describe('forest models', () => {
  it('places the receiver below Forest terrain and hides it with a transparent background', () => {
    const scene = new ContributionScene({ mode: 'forest', mapping: absolute });
    const light = new DirectionalLight();
    try {
      scene.setData(loadSamplePreset('zero'));
      const bounds = scene.getBounds()!;
      scene.floatingStage.update(bounds, '#0d1117', light);
      expect(scene.floatingStage.ground.visible).toBe(true);
      expect(scene.floatingStage.ground.receiveShadow).toBe(true);
      expect(scene.floatingStage.ground.position.y).toBeLessThan(bounds.minY!);
      expect(scene.root.getObjectByName('forest-soil')?.castShadow).toBe(true);
      scene.floatingStage.update(bounds, 'transparent', light);
      expect(scene.floatingStage.ground.visible).toBe(false);
    } finally {
      scene.dispose();
      light.dispose();
    }
  });

  it('narrows the soil rim while keeping oversized edge crowns in the export bounds', () => {
    const scene = new ContributionScene({
      mode: 'forest', mapping: absolute,
      forest: { ...FOREST_DIMENSION_PRESETS.dense, plantScale: 1.8, canopyScale: 1.55, cellSpacing: 0.5 },
    }, { weekSpacing: 0.25, daySpacing: 0.5 });
    try {
      const calendar = loadSamplePreset('singleWeek');
      calendar.weeks[0]![0]!.count = 500;
      scene.setData(calendar);
      const soil = scene.root.getObjectByName('forest-soil')!;
      const actualSoil = new Box3().setFromObject(soil);
      expect(actualSoil.max.x - actualSoil.min.x).toBeCloseTo(0.25 * 0.5 + 2 * 0.85);
      const actual = new Box3();
      const instance = new Matrix4();
      const point = new Vector3();
      scene.root.updateMatrixWorld(true);
      scene.root.traverse((mesh) => {
        if (!(mesh instanceof Mesh)) return;
        const vertices = mesh.geometry.getAttribute('position');
        for (let i = 0; i < (mesh instanceof InstancedMesh ? mesh.count : 1); i++) {
          if (mesh instanceof InstancedMesh) mesh.getMatrixAt(i, instance);
          else instance.identity();
          for (let j = 0; j < vertices.count; j++) {
            point.fromBufferAttribute(vertices, j).applyMatrix4(instance).applyMatrix4(mesh.matrixWorld);
            actual.expandByPoint(point);
          }
        }
      });
      const framing = scene.getBounds()!;
      expect(framing.width / 2 + 1e-6).toBeGreaterThanOrEqual(Math.max(Math.abs(actual.min.x), actual.max.x));
      expect(framing.depth / 2 + 1e-6).toBeGreaterThanOrEqual(Math.max(Math.abs(actual.min.z), actual.max.z));
      expect(framing.height + 1e-6).toBeGreaterThanOrEqual(actual.max.y);
    } finally {
      scene.dispose();
    }
  });

  it('changes ground and trail colors while retaining the terrain positions', () => {
    const scene = new ContributionScene({ mode: 'forest' });
    try {
      scene.setData(loadSamplePreset('zero'));
      const soil = () => (scene.root.getObjectByName('forest-soil') as Mesh).geometry;
      const before = soil().getAttribute('color').array.slice();
      const positions = soil().getAttribute('position').array.slice();
      scene.setOptions({ soilColor: '#755968' });
      expect(soil().getAttribute('color').array).not.toEqual(before);
      expect(soil().getAttribute('position').array).toEqual(positions);
      expect(() => scene.setOptions({ soilColor: 'red' })).toThrow('Soil color');
      expect(scene.getOptions().soilColor).toBe('#755968');
    } finally {
      scene.dispose();
    }
  });

  it('edits tree materials in place without tinting grass', () => {
    const scene = new ContributionScene({ mode: 'forest' });
    try {
      const calendar = loadSamplePreset('high');
      calendar.weeks[22]![1]!.count = 1;
      calendar.weeks[22]![2]!.count = 24;
      calendar.weeks[22]![3]!.count = 2;
      calendar.weeks[22]![4]!.count = 6;
      scene.setData(calendar);
      const byPart = (species: string, part: string) =>
        scene.root.children[0]!.children.find((child) => child.name.startsWith(species + '-') && child.name.endsWith('-' + part)) as InstancedMesh;
      const leaves = byPart('pine', 'foliage');
      const bark = byPart('pine', 'bark');
      const grass = byPart('grass', 'foliage');
      const geometry = leaves.geometry;
      scene.setOptions({ plantFinish: null, treeLeafTint: '#65af5a', treeBarkTint: '#937158', treeRoughness: 0.4 });
      expect(byPart('pine', 'foliage').geometry).toBe(geometry);
      expect((leaves.material as MeshStandardMaterial).color.getHexString()).toBe('65af5a');
      expect((bark.material as MeshStandardMaterial).color.getHexString()).toBe('937158');
      expect((leaves.material as MeshStandardMaterial).roughness).toBe(0.4);
      expect((grass.material as MeshStandardMaterial).color.getHexString()).toBe('ffffff');
      scene.setOptions({ groundPlantAppearance: {
        grass: { tint: '#7db956', roughness: 0.65 },
        flower: { tint: '#f7cc73', roughness: 0.45 },
        shrub: { tint: '#428e73', roughness: 0.85 },
      } });
      const style = (mesh: InstancedMesh) => mesh.material as MeshStandardMaterial;
      expect(style(grass).color.getHexString()).toBe('7db956');
      expect(style(byPart('wildflower', 'foliage')).color.getHexString()).toBe('f7cc73');
      expect(style(byPart('fern', 'foliage')).color.getHexString()).toBe('428e73');
      expect(style(scene.root.getObjectByName('influence-grass') as InstancedMesh).color.getHexString()).toBe('7db956');
      expect(style(byPart('wildflower', 'foliage')).roughness).toBe(0.45);
      expect(style(leaves).color.getHexString()).toBe('65af5a');
      scene.setOptions({ plantFinish: 0.53 });
      for (const mesh of [leaves, bark, grass, byPart('wildflower', 'foliage'), byPart('fern', 'foliage'),
        scene.root.getObjectByName('influence-grass') as InstancedMesh]) {
        expect(style(mesh).roughness).toBe(0.53);
      }
      expect(style(byPart('wildflower', 'foliage')).color.getHexString()).toBe('f7cc73');
    } finally {
      scene.dispose();
    }
  });

  it('normalizes each variant and respects its species footprint', () => {
    for (const species of Object.keys(PLANT_CATALOG) as PlantSpecies[]) for (let variant = 0; variant < PLANT_VARIANTS; variant++) {
      const { radius } = PLANT_CATALOG[species];
      let highest = 0;
      const parts = PLANT_MODELS[species].build(variant);
      for (const { geometry } of parts) {
        const positions = geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          highest = Math.max(highest, positions.getY(i));
          expect(Math.hypot(positions.getX(i), positions.getZ(i))).toBeLessThanOrEqual(radius);
          expect(positions.getY(i)).toBeGreaterThanOrEqual(-0.01);
        }
        geometry.dispose();
      }
      expect(highest).toBeCloseTo(1);
    }
  });

  it('keeps a year of the highest-detail species within the E3a vertex budget', () => {
    const scene = new ContributionScene({ mode: 'forest', mapping: absolute });
    const calendar = loadSamplePreset('year');
    for (const week of calendar.weeks) for (const day of week) {
      if (day) day.count = 15;
    }
    scene.setData(calendar);
    let submitted = 0;
    scene.root.traverse((obj) => {
      if (obj instanceof Mesh) {
        submitted += (obj instanceof InstancedMesh ? obj.count : 1)
          * (obj.geometry.index?.count ?? obj.geometry.getAttribute('position').count);
      }
    });
    expect(submitted).toBeLessThanOrEqual(300_000);
    scene.dispose();
  });

  it('resolves instances to the calendar, excludes the ground and disposes forest resources on switch', () => {
    const scene = new ContributionScene({ mode: 'forest', mapping: absolute });
    const calendar = loadSamplePreset('high');
    scene.setData(calendar);
    const group = scene.root.children[0]!;
    const meshes = group.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
    expect(meshes.length).toBeGreaterThan(0);
    let vertices = 0;
    let disposed = 0;
    for (const mesh of meshes) {
      vertices += mesh.count * mesh.geometry.getAttribute('position').count;
      mesh.addEventListener('dispose', () => disposed++);
      const plant = scene.resolvePlantHit({ object: mesh, instanceId: 0, point: new Vector3(), distance: 0 })!;
      expect(calendar.weeks[plant.week]?.[plant.weekday]).toMatchObject({ date: plant.date, count: plant.count });
      expect(scene.cellPosition(plant.week, plant.weekday)).toEqual([plant.renderX, plant.plantHeight + terrainY(plant.renderX, plant.renderZ) - 0.02, plant.renderZ]);
    }
    expect(group.children.length).toBeLessThanOrEqual(80);
    expect(vertices).toBeLessThanOrEqual(300_000);
    expect(scene.resolvePlantHit({ object: new Object3D(), point: new Vector3(), distance: 0 })).toBeNull();
    expect(scene.getBounds()?.height).toBeGreaterThan(1);
    scene.setOptions({ mode: 'ocean' });
    expect(disposed).toBe(meshes.length);
    scene.dispose();
  });
});
