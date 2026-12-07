import { describe, expect, it } from 'vitest';
import {
  assertExportSize,
  EXPORT_MAX_PX,
  ExportError,
  exportFileName,
  isBlankImage,
  PRESET_SIZES,
  readPngSize,
  resolveExportSize,
} from '../src/exporter/png';

// A real 1×1 PNG.
const ONE_PX_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

describe('T12 PNG validity', () => {
  it('reads the size of a real PNG', () => {
    expect(readPngSize(ONE_PX_PNG)).toEqual({ width: 1, height: 1 });
  });

  it('rejects non-PNG bytes', () => {
    expect(() => readPngSize(new Uint8Array(30))).toThrow(ExportError);
    const jpeg = new Uint8Array(30);
    jpeg.set([0xff, 0xd8, 0xff]);
    expect(() => readPngSize(jpeg)).toThrow(/not a valid PNG/);
    expect(() => readPngSize(ONE_PX_PNG.slice(0, 10))).toThrow(ExportError);
  });
});

describe('T12 empty-capture detection', () => {
  const image = (w: number, h: number, fill: [number, number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) data.set(fill, i);
    return data;
  };

  it('flags a uniform or fully transparent image as blank', () => {
    expect(isBlankImage(image(16, 8, [13, 17, 23, 255]))).toBe(true); // background only
    expect(isBlankImage(image(16, 8, [0, 0, 0, 0]))).toBe(true); // transparent only
    expect(isBlankImage(new Uint8ClampedArray(0))).toBe(true);
  });

  it('accepts an image with visible content, ignoring tiny noise', () => {
    const img = image(16, 8, [13, 17, 23, 255]);
    img.set([60, 140, 200, 255], 4 * 40);
    expect(isBlankImage(img)).toBe(false);
    const noisy = image(16, 8, [13, 17, 23, 255]);
    noisy.set([14, 18, 24, 255], 4 * 3);
    expect(isBlankImage(noisy)).toBe(true);
    // Transparent background with something drawn is not blank.
    const transparent = image(16, 8, [0, 0, 0, 0]);
    transparent.set([60, 140, 200, 255], 4 * 10);
    expect(isBlankImage(transparent)).toBe(false);
  });
});

describe('F14 export sizes', () => {
  const viewport = { width: 1000, height: 600, pixelRatio: 2 };

  it('uses fixed preset sizes', () => {
    expect(resolveExportSize('banner', viewport)).toEqual(PRESET_SIZES.banner);
    expect(resolveExportSize('social', viewport)).toEqual(PRESET_SIZES.social);
    expect(resolveExportSize('square', viewport)).toEqual(PRESET_SIZES.square);
  });

  it('exports the current view at up to 2× and keeps its aspect within the cap', () => {
    expect(resolveExportSize('view', viewport)).toEqual({ width: 2000, height: 1200 });
    expect(resolveExportSize('view', { width: 1000, height: 600, pixelRatio: 3 })).toEqual({ width: 2000, height: 1200 });
    expect(resolveExportSize('view', { width: 375, height: 812, pixelRatio: 1 })).toEqual({ width: 375, height: 812 });
    const big = resolveExportSize('view', { width: 3000, height: 1500, pixelRatio: 2 });
    expect(big.width).toBe(EXPORT_MAX_PX);
    expect(big.width / big.height).toBeCloseTo(2, 2);
    const capped = resolveExportSize('banner', viewport, 640);
    expect(capped).toEqual({ width: 640, height: 200 });
  });

  it('rejects sizes outside 16–max px', () => {
    expect(() => assertExportSize(8, 100)).toThrow(ExportError);
    expect(() => assertExportSize(100, 5000)).toThrow(/16–4096/);
    expect(() => assertExportSize(100.5, 100)).toThrow(ExportError);
  });
});

describe('export file names', () => {
  const date = new Date('2026-12-02T10:00:00Z');
  it('names the source and style, and never uses odd characters', () => {
    expect(exportFileName({ username: 'Octo-Cat', sample: false, mode: 'ocean', date })).toBe('jandikit-octo-cat-ocean-2026-12-02.png');
    expect(exportFileName({ username: 'octocat', sample: true, mode: 'carpet', date })).toBe('jandikit-sample-carpet-2026-12-02.png');
    expect(exportFileName({ username: '../../etc', sample: false, mode: 'image', date })).toBe('jandikit-etc-image-2026-12-02.png');
  });
});
