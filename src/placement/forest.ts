import { ABSOLUTE_MID_LAYER, FOREST_BANDS, FOREST_PALETTE_PRESETS, PLANT_CATALOG, type PlantSpecies, type ForestPalette } from '../core/forestPalette';
import { ABSOLUTE_CUTS, DEFAULT_MAPPING, contributionCuts, contributionGrowth, levelFor, type ContributionCuts,
  type ContributionLevel, type ContributionMapping } from '../core/contributionPolicy';
import { createRandom, FOREST_DIMENSION_PRESETS, observedCell, type ForestDimensions, type Heightmap, type ObservedCell } from '../core';
import { cellX, cellZ, type GridSpacing } from '../geometry/grid';

export const PLANT_VARIANTS = 3;
const MIN_TREE_CROWN_FACTOR = 0.78;
export { FOREST_BANDS, type PlantSpecies } from '../core/forestPalette';
export const PLANT_LABELS = Object.fromEntries(
  Object.entries(PLANT_CATALOG).map(([id, { label }]) => [id, label]),
) as Record<PlantSpecies, string>;

export interface VegetationProfile {
  plantSpecies: PlantSpecies;
  plantHeight: number;
  canopyWidth: number;
  grassDensity: number;
  groundGreenness: number;
  influenceRadius: number;
}

export function vegetationForCount(count: number, cuts: ContributionCuts = ABSOLUTE_CUTS, halfGrowth?: number): VegetationProfile | null {
  const level = levelFor(count, cuts);
  if (!level) return null;
  const band = FOREST_BANDS[level - 1]!;
  const growth = contributionGrowth(count, halfGrowth);
  const strength = Math.log1p(count) / (Math.log1p(count) + 2.2);
  return {
    plantSpecies: band.species,
    plantHeight: growth.height,
    canopyWidth: growth.width,
    grassDensity: 0.10 + 0.75 * strength,
    groundGreenness: 0.27 + 0.66 * strength,
    influenceRadius: 0.75 + 1.24 * strength,
  };
}

export interface PlantInstance extends ObservedCell, VegetationProfile {
  level: ContributionLevel;
  renderX: number;
  renderZ: number;
  canopyDepth: number;
  band: typeof FOREST_BANDS[number]['label'];
  variant: number;
  x: number;
  z: number;
  rotation: number;
  tint: number;
}

export function placeForest(
  map: Heightmap,
  layoutSpacing: GridSpacing,
  seed = 20261202,
  dimensions: Readonly<ForestDimensions> = FOREST_DIMENSION_PRESETS.existing,
  palette: ForestPalette = FOREST_PALETTE_PRESETS.original,
  mapping: ContributionMapping = DEFAULT_MAPPING,
  halfGrowth?: number,
): PlantInstance[] {
  const spacing = { x: layoutSpacing.x * dimensions.cellSpacing, z: layoutSpacing.z * dimensions.cellSpacing };
  const plants: PlantInstance[] = [];
  const cuts = contributionCuts(map.counts, mapping);
  for (let w = 0; w < map.weeks; w++) for (let d = 0; d < map.days; d++) {
    const cell = observedCell(map, w, d);
    if (!cell) continue;
    const profile = vegetationForCount(cell.count, cuts, halfGrowth);
    if (!profile) continue;
    const band = FOREST_BANDS.find(({ species }) => species === profile.plantSpecies)!;
    const daySeed = seed ^ Number(cell.date.replaceAll('-', ''));
    const random = createRandom(daySeed);
    const choices: readonly PlantSpecies[] = mapping.mode === 'absolute' && band.species === 'fern'
      ? ABSOLUTE_MID_LAYER[cell.count <= ABSOLUTE_MID_LAYER[0].max ? 0 : 1].choices
      : band.choices;
    const selection = choices.filter((species) => palette[band.species].includes(species));
    const choose = createRandom(daySeed ^ 0x2eb31fa9);
    const plantSpecies = selection[Math.floor(choose() * selection.length)] ?? choices[0]!;
    const rotation = random() * Math.PI * 2;
    const variant = Math.floor(random() * PLANT_VARIANTS);
    const tree = PLANT_CATALOG[plantSpecies].woody;
    const canopy = profile.canopyWidth * (tree ? dimensions.canopyScale : 1) * (0.88 + random() * 0.24);
    plants.push({
      ...cell, ...profile, plantSpecies, band: band.label, level: levelFor(cell.count, cuts),
      x: cellX(w, map.weeks, spacing),
      z: cellZ(d, map.days, spacing),
      renderX: cellX(w, map.weeks, spacing),
      renderZ: cellZ(d, map.days, spacing),
      rotation, variant,
      plantHeight: profile.plantHeight * dimensions.plantScale,
      canopyWidth: canopy, canopyDepth: canopy,
      influenceRadius: profile.influenceRadius * dimensions.influenceRadius,
      tint: 0.79 + random() * 0.21,
    });
  }

  // Ease overlaps between nearby crowns of similar height. The final tree
  // width has a floor, so dense stands can interleave instead of flattening.
  // In adjusted layouts a neighbour along X cannot narrow the crown along Z.
  const uncompressed = dimensions.cellSpacing >= 1;
  const xFactors = new Float64Array(plants.length).fill(1);
  const zFactors = new Float64Array(plants.length).fill(1);
  const maxOverlapDistance = plants.reduce((max, plant) => Math.max(max, plant.canopyWidth * 0.65), 0);
  for (let i = 0; i < plants.length; i++) {
    const a = plants[i]!;
    for (let j = i + 1; j < plants.length; j++) {
      const b = plants[j]!;
      const dx = b.x - a.x;
      if (dx > maxOverlapDistance) break;
      if (Math.min(a.plantHeight, b.plantHeight) < 0.61 * Math.max(a.plantHeight, b.plantHeight)) continue;
      const dz = Math.abs(b.z - a.z);
      const combinedRadius = (a.canopyWidth + b.canopyWidth) / 2;
      const limit = Math.hypot(dx, dz) / 0.65;
      if (limit >= combinedRadius) continue;
      const factor = limit / combinedRadius;
      if (uncompressed || dx >= dz) {
        xFactors[i] = Math.min(xFactors[i]!, factor);
        xFactors[j] = Math.min(xFactors[j]!, factor);
      }
      if (uncompressed || dz >= dx) {
        zFactors[i] = Math.min(zFactors[i]!, factor);
        zFactors[j] = Math.min(zFactors[j]!, factor);
      }
    }
  }
  plants.forEach((plant, i) => {
    const minimum = PLANT_CATALOG[plant.plantSpecies].woody ? MIN_TREE_CROWN_FACTOR : 0;
    plant.canopyWidth *= Math.max(minimum, xFactors[i]!);
    plant.canopyDepth *= Math.max(minimum, zFactors[i]!);
  });
  easeTrunkOverlap(plants, spacing);
  return plants;
}


// Stem footprint approximations use the normalized model's crown diameter.
const STEM_RATIO: Partial<Record<PlantSpecies, number>> = {
  pine: 0.13, fir: 0.12, birch: 0.09, oak: 0.16, 'autumn-tree': 0.15, sapling: 0.10,
};

function easeTrunkOverlap(plants: PlantInstance[], spacing: GridSpacing): void {
  const stems = plants.filter((plant) => PLANT_CATALOG[plant.plantSpecies].woody);
  const limitX = spacing.x * 0.22, limitZ = spacing.z * 0.22;
  const radius = (p: PlantInstance) => Math.max(p.canopyWidth, p.canopyDepth) * (STEM_RATIO[p.plantSpecies] ?? 0);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < stems.length; i++) for (let j = i + 1; j < stems.length; j++) {
      const a = stems[i]!, b = stems[j]!;
      if (b.x - a.x > 1 + 2 * limitX) break;
      const dx = b.renderX - a.renderX, dz = b.renderZ - a.renderZ;
      const distance = Math.hypot(dx, dz);
      const overlap = radius(a) + radius(b) - distance;
      if (overlap <= 0 || distance <= 1e-8) continue;
      const shiftX = dx * overlap / distance * 0.5;
      const shiftZ = dz * overlap / distance * 0.5;
      a.renderX = fitOffset(a.renderX - shiftX, a.x, limitX);
      a.renderZ = fitOffset(a.renderZ - shiftZ, a.z, limitZ);
      b.renderX = fitOffset(b.renderX + shiftX, b.x, limitX);
      b.renderZ = fitOffset(b.renderZ + shiftZ, b.z, limitZ);
    }
  }
}

const fitOffset = (value: number, center: number, limit: number) =>
  Math.max(center - limit, Math.min(center + limit, value));
