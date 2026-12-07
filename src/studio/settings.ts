import {
  DEFAULT_LAYOUT,
  GROUND_PLANT_KINDS,
  type GroundPlantAppearance,
  DEFAULT_RENDER_OPTIONS,
  HEIGHT_SCALE_MAX,
  HEIGHT_SCALE_MIN,
  IMAGE_FITS,
  isHexColor,
  sanitizeForestPalette,
  sanitizeMapping,
  isForestDimensionValue,
  FOREST_DIMENSION_CONTROLS,
  type ForestDimensions,
  isValidLayout,
  RENDER_MODES,
  SMOOTHING_MAX,
  SMOOTHING_MIN,
  type LayoutOptions,
  type RenderOptions,
} from '../core';

/**
 * Studio settings remembered per browser (a convenience only: nothing here is
 * shared or required). The user's image and data are never stored.
 *
 * v2 (JandiKit): shared settings (layout, camera) next to the render options.
 * Mode-specific groups (ocean, floating, forest) will be added as their own
 * keys in later stages; unknown keys are ignored when reading.
 * v1 (wavesll): { options, autoRotate } under 'wavesll:studio:v1' — migrated once.
 */
export interface StudioSettings {
  version: 2;
  options: RenderOptions;
  layout: LayoutOptions;
  autoRotate: boolean;
}

export const SETTINGS_KEY = 'jandikit:studio:v2';
export const LEGACY_SETTINGS_KEY = 'wavesll:studio:v1';

export const STUDIO_START_MODE = 'forest' as const;

export function defaultSettings(): StudioSettings {
  return { version: 2, options: { ...DEFAULT_RENDER_OPTIONS, mode: STUDIO_START_MODE }, layout: { ...DEFAULT_LAYOUT }, autoRotate: false };
}

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function sanitizeOptions(raw: unknown): RenderOptions {
  const d = DEFAULT_RENDER_OPTIONS;
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof RenderOptions, unknown>>;
  const forest: ForestDimensions = { ...d.forest };
  if (typeof o.forest === 'object' && o.forest !== null) {
    const stored = o.forest as Partial<Record<keyof ForestDimensions, unknown>>;
    for (const { key } of FOREST_DIMENSION_CONTROLS) {
      const value = stored[key];
      if (isForestDimensionValue(key, value)) forest[key] = value;
    }
  }
  const rawAppearance = o.groundPlantAppearance as Partial<GroundPlantAppearance> | null | undefined;
  const groundPlantAppearance = Object.fromEntries(GROUND_PLANT_KINDS.map((kind) => {
    const source = rawAppearance?.[kind];
    const fallback = d.groundPlantAppearance[kind];
    return [kind, {
      tint: isHexColor(source?.tint) ? source.tint : fallback.tint,
      roughness: inRange(source?.roughness, 0.15, 1) ? source.roughness : fallback.roughness,
    }];
  })) as GroundPlantAppearance;
  const hasLegacyFinish = (inRange(o.treeRoughness, 0.15, 1) && o.treeRoughness !== d.treeRoughness)
    || GROUND_PLANT_KINDS.some((kind) => groundPlantAppearance[kind].roughness !== d.groundPlantAppearance[kind].roughness);
  const plantFinish = inRange(o.plantFinish, 0.15, 1) ? o.plantFinish
    : o.plantFinish === null || (o.plantFinish === undefined && hasLegacyFinish) ? null : d.plantFinish;
  return {
    forest,
    groundPlantAppearance,
    plantFinish,
    forestPalette: sanitizeForestPalette(o.forestPalette),
    mapping: sanitizeMapping(o.mapping),
    growthHalf: inRange(o.growthHalf, 0.01, 500) ? o.growthHalf : d.growthHalf,
    seed: typeof o.seed === 'number' && Number.isSafeInteger(o.seed) && inRange(o.seed, 0, 0xffffffff) ? o.seed : d.seed,
    lightScale: inRange(o.lightScale, 0.25, 2) ? o.lightScale : d.lightScale,
    treeLeafTint: isHexColor(o.treeLeafTint) ? o.treeLeafTint : d.treeLeafTint,
    treeBarkTint: isHexColor(o.treeBarkTint) ? o.treeBarkTint : d.treeBarkTint,
    treeRoughness: inRange(o.treeRoughness, 0.15, 1) ? o.treeRoughness : d.treeRoughness,
    soilColor: isHexColor(o.soilColor) ? o.soilColor : d.soilColor,
    forestFloor: typeof o.forestFloor === 'boolean' ? o.forestFloor : d.forestFloor,
    mode: RENDER_MODES.includes(o.mode as never) ? (o.mode as RenderOptions['mode']) : STUDIO_START_MODE,
    expression: o.expression === 'art' ? 'art' : d.expression,
    styleStrength: inRange(o.styleStrength, 0, 1) ? o.styleStrength : d.styleStrength,
    heightScale: inRange(o.heightScale, HEIGHT_SCALE_MIN, HEIGHT_SCALE_MAX) ? o.heightScale : d.heightScale,
    smoothing: inRange(o.smoothing, SMOOTHING_MIN, SMOOTHING_MAX) ? o.smoothing : d.smoothing,
    imageFit: IMAGE_FITS.includes(o.imageFit as never) ? (o.imageFit as RenderOptions['imageFit']) : d.imageFit,
    color: isHexColor(o.color) ? o.color : d.color,
    background: o.background === 'transparent' || isHexColor(o.background) ? (o.background as string) : d.background,
  };
}

/**
 * Keeps each valid field and falls back to the default for anything else.
 * Accepts both v2 objects and legacy v1 objects (which have no layout).
 */
export function sanitizeSettings(raw: unknown): StudioSettings {
  const base = defaultSettings();
  if (typeof raw !== 'object' || raw === null) return base;
  const r = raw as { options?: unknown; layout?: unknown; autoRotate?: unknown };
  const layout = isValidLayout(r.layout)
    ? { weekSpacing: r.layout.weekSpacing, daySpacing: r.layout.daySpacing }
    : base.layout;
  return {
    version: 2,
    options: sanitizeOptions(r.options),
    layout,
    autoRotate: typeof r.autoRotate === 'boolean' ? r.autoRotate : base.autoRotate,
  };
}

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Never throws: private windows and blocked storage just give the defaults.
 * If only legacy v1 settings exist they are converted, saved as v2, and the
 * v1 entry is removed.
 */
export function loadSettings(storage: Store | null | undefined): StudioSettings {
  try {
    const current = storage?.getItem(SETTINGS_KEY);
    if (current) return sanitizeSettings(JSON.parse(current));
    const legacy = storage?.getItem(LEGACY_SETTINGS_KEY);
    if (!legacy) return defaultSettings();
    const migrated = sanitizeSettings(JSON.parse(legacy));
    saveSettings(storage, migrated);
    if (storage?.getItem(SETTINGS_KEY)) storage.removeItem?.(LEGACY_SETTINGS_KEY);
    return migrated;
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(storage: Store | null | undefined, settings: StudioSettings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: settings simply are not remembered.
  }
}
