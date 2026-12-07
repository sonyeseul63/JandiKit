/**
 * PNG export helpers (pure; no WebGL/DOM). The capture itself lives in
 * Viewer.exportPng(), which renders one frame at the export size and hands the
 * canvas to toBlob() in the same task — no preserveDrawingBuffer needed.
 */
export type ExportPreset = 'view' | 'banner' | 'social' | 'square' | 'readme400' | 'readme500' | 'readme600';
export const EXPORT_PRESETS: readonly ExportPreset[] = ['readme400', 'readme500', 'readme600', 'view', 'banner', 'social', 'square'];

/** Fixed sizes; 'view' uses the on-screen canvas size × scale. */
export const PRESET_SIZES: Record<Exclude<ExportPreset, 'view'>, { width: number; height: number }> = {
  readme400: { width: 1200, height: 400 },
  readme500: { width: 1200, height: 500 },
  readme600: { width: 1200, height: 600 },
  banner: { width: 1280, height: 400 }, // fits a GitHub profile README nicely
  social: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
};

export const EXPORT_MIN_PX = 16;
export const EXPORT_MAX_PX = 4096;

export type ExportErrorCode = 'size' | 'empty' | 'encode' | 'unavailable';

export class ExportError extends Error {
  override name = 'ExportError';
  readonly code: ExportErrorCode;

  constructor(message: string, code: ExportErrorCode) {
    super(message);
    this.code = code;
  }
}

/**
 * Pixel size for a preset. 'view' keeps the screen's aspect at up to 2× its
 * CSS size. Everything is capped to `max` per side (keeping the aspect).
 */
export function resolveExportSize(
  preset: ExportPreset,
  viewport: { width: number; height: number; pixelRatio: number },
  max = EXPORT_MAX_PX,
): { width: number; height: number } {
  let width: number;
  let height: number;
  if (preset === 'view') {
    const scale = Math.min(2, Math.max(1, viewport.pixelRatio));
    width = viewport.width * scale;
    height = viewport.height * scale;
  } else {
    ({ width, height } = PRESET_SIZES[preset]);
  }
  const shrink = Math.min(1, max / width, max / height);
  width = Math.round(width * shrink);
  height = Math.round(height * shrink);
  assertExportSize(width, height, max);
  return { width, height };
}

export function assertExportSize(width: number, height: number, max = EXPORT_MAX_PX): void {
  const ok = (n: number) => Number.isInteger(n) && n >= EXPORT_MIN_PX && n <= max;
  if (!ok(width) || !ok(height)) {
    throw new ExportError(`Export size must be ${EXPORT_MIN_PX}–${max} px per side, got ${width}×${height}.`, 'size');
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Reads width/height from a PNG's IHDR chunk. Throws ExportError if the bytes are not a PNG. */
export function readPngSize(bytes: Uint8Array): { width: number; height: number } {
  const ihdr = [0x49, 0x48, 0x44, 0x52];
  const valid =
    bytes.length >= 24 && PNG_SIGNATURE.every((b, i) => bytes[i] === b) && ihdr.every((b, i) => bytes[12 + i] === b);
  if (!valid) throw new ExportError('The exported file is not a valid PNG.', 'encode');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * True if an RGBA image has (almost) no visible content: every pixel matches
 * the first one within `tolerance`, or everything is fully transparent.
 */
export function isBlankImage(rgba: Uint8ClampedArray | Uint8Array, tolerance = 2): boolean {
  if (rgba.length < 4) return true;
  let allTransparent = true;
  const [r0, g0, b0, a0] = [rgba[0]!, rgba[1]!, rgba[2]!, rgba[3]!];
  let uniform = true;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! !== 0) allTransparent = false;
    if (
      Math.abs(rgba[i]! - r0) > tolerance ||
      Math.abs(rgba[i + 1]! - g0) > tolerance ||
      Math.abs(rgba[i + 2]! - b0) > tolerance ||
      Math.abs(rgba[i + 3]! - a0) > tolerance
    ) {
      uniform = false;
    }
    if (!allTransparent && !uniform) return false;
  }
  return true;
}

/** e.g. jandikit-octocat-ocean-2026-12-02.png / jandikit-sample-carpet-2026-12-02.png */
export function exportFileName(parts: { username?: string; sample: boolean; mode: string; date: Date }): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  const who = parts.sample ? 'sample' : clean(parts.username ?? 'github');
  return `jandikit-${who}-${clean(parts.mode)}-${parts.date.toISOString().slice(0, 10)}.png`;
}
