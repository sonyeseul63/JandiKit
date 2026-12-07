export const FOREST_BANDS = [
  { min: 1, max: 3, label: 'Sprout', species: 'grass', low: 0.15, high: 0.30, radius: 0.55, crown: [0.10, 0.19], choices: ['grass'] },
  { min: 4, max: 9, label: 'Shrub', species: 'fern', low: 0.35, high: 0.65, radius: 0.82, crown: [0.23, 0.39], choices: ['fern', 'shrub', 'sapling'] },
  { min: 10, max: 19, label: 'Tree', species: 'birch', low: 0.7, high: 1.1, radius: 0.52, crown: [0.36, 0.67], choices: ['birch', 'autumn-tree', 'pine'] },
  { min: 20, max: 40, label: 'Tall tree', species: 'pine', low: 1.2, high: 1.8, radius: 0.38, crown: [0.52, 0.84], choices: ['pine', 'fir', 'oak', 'autumn-tree'] },
] as const;

export const ABSOLUTE_MID_LAYER = [
  { min: 4, max: 6, choices: ['fern', 'shrub'] },
  { min: 7, max: 9, choices: ['sapling'] },
] as const;

export type PlantSpecies = typeof FOREST_BANDS[number]['choices'][number] | 'wildflower';
export type ForestBandId = typeof FOREST_BANDS[number]['species'];
export type ForestPalette = Readonly<Record<ForestBandId, readonly PlantSpecies[]>>;

export const PLANT_CATALOG = {
  grass: { label: 'Grass', radius: 0.55, woody: false },
  wildflower: { label: 'Wildflower', radius: 0.48, woody: false },
  fern: { label: 'Fern', radius: 0.82, woody: false },
  shrub: { label: 'Shrub', radius: 0.70, woody: false },
  sapling: { label: 'Sapling', radius: 0.47, woody: true },
  birch: { label: 'Birch', radius: 0.52, woody: true },
  'autumn-tree': { label: 'Autumn tree', radius: 0.59, woody: true },
  pine: { label: 'Pine', radius: 0.38, woody: true },
  fir: { label: 'Fir', radius: 0.41, woody: true },
  oak: { label: 'Oak', radius: 0.62, woody: true },
} as const satisfies Record<PlantSpecies, { label: string; radius: number; woody: boolean }>;

export const FOREST_LINEUP_ROWS = [
  [
    { species: 'grass', band: 'grass' }, { species: 'wildflower', band: 'grass' },
    { species: 'fern', band: 'fern' }, { species: 'shrub', band: 'fern' }, { species: 'sapling', band: 'fern' },
  ],
  [
    { species: 'birch', band: 'birch' }, { species: 'autumn-tree', band: 'birch' },
    { species: 'pine', band: 'pine' }, { species: 'fir', band: 'pine' }, { species: 'oak', band: 'pine' },
  ],
] as const satisfies readonly (readonly { species: PlantSpecies; band: ForestBandId }[])[];

export const FOREST_PALETTE_PRESETS = {
  original: { grass: ['grass'], fern: ['fern'], birch: ['birch'], pine: ['pine'] },
  pine: { grass: ['grass'], fern: ['fern', 'sapling'], birch: ['pine'], pine: ['pine', 'fir'] },
  mixed: { grass: ['grass'], fern: ['fern', 'shrub', 'sapling'], birch: ['birch', 'pine'], pine: ['oak', 'pine', 'fir'] },
  autumn: { grass: ['grass'], fern: ['shrub', 'sapling'], birch: ['autumn-tree', 'birch'], pine: ['oak', 'autumn-tree'] },
  wildflower: { grass: ['grass'], fern: ['shrub', 'fern'], birch: ['birch', 'autumn-tree'], pine: ['oak'] },
} as const satisfies Record<string, ForestPalette>;

export function sanitizeForestPalette(raw: unknown): ForestPalette {
  const candidate = raw as Partial<Record<ForestBandId, unknown>> | null | undefined;
  const result = {} as Record<ForestBandId, readonly PlantSpecies[]>;
  for (const band of FOREST_BANDS) {
    const selection = candidate?.[band.species];
    const valid = Array.isArray(selection) ? band.choices.filter((species) => selection.includes(species)) : [];
    result[band.species] = valid.length > 0 ? valid : [band.species];
  }
  return result;
}

export function sameForestPalette(a: ForestPalette, b: ForestPalette): boolean {
  return FOREST_BANDS.every(({ species }) =>
    a[species].length === b[species].length && a[species].every((choice) => b[species].includes(choice)),
  );
}
