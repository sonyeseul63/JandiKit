import { describe, expect, it } from 'vitest';
import { buildHeightmap, computeHeights } from '../src/core';
import { buildGridLayout } from '../src/geometry/grid';
import { imageUvTransform } from '../src/renderers/imageFit';
import { createSampleCalendar } from '../src/providers/mock';
import {
  ImageLoadError,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  validateImageDimensions,
  validateImageFile,
} from '../src/viewer/imageLoader';

function code(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(ImageLoadError);
    return (e as ImageLoadError).code;
  }
}

describe('T13 image input validation', () => {
  it('accepts PNG/JPEG/WebP up to 10 MiB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      expect(code(() => validateImageFile({ type, size: 1, name: 'a' }))).toBeNull();
      expect(code(() => validateImageFile({ type, size: MAX_IMAGE_BYTES, name: 'a' }))).toBeNull();
    }
  });

  it('rejects other formats, empty files and files over 10 MiB, with a readable message', () => {
    expect(code(() => validateImageFile({ type: 'image/gif', size: 10, name: 'a.gif' }))).toBe('type');
    expect(code(() => validateImageFile({ type: '', size: 10, name: 'x' }))).toBe('type');
    expect(code(() => validateImageFile({ type: 'image/png', size: 0, name: 'e.png' }))).toBe('empty');
    expect(code(() => validateImageFile({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1, name: 'big.jpg' }))).toBe('file-size');
    expect(() => validateImageFile({ type: 'image/jpeg', size: 12 * 1024 * 1024, name: 'big.jpg' })).toThrow(/12\.0 MiB.*10\.0 MiB/);
  });

  it('rejects images larger than 4096 × 4096 px', () => {
    expect(code(() => validateImageDimensions(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION))).toBeNull();
    expect(code(() => validateImageDimensions(MAX_IMAGE_DIMENSION + 1, 10))).toBe('dimensions');
    expect(code(() => validateImageDimensions(10, MAX_IMAGE_DIMENSION + 1))).toBe('dimensions');
    expect(code(() => validateImageDimensions(0, 10))).toBe('decode');
  });
});

/** Image coords (0..1 across the real picture) from a surface uv, undoing the texture padding. */
function toImage(t: ReturnType<typeof imageUvTransform>, w: number, h: number, pad: number, u: number, v: number) {
  const texU = u * t.repeatX + t.offsetX;
  const texV = v * t.repeatY + t.offsetY;
  return [(texU * (w + 2 * pad) - pad - 0.5) / (w - 1), (texV * (h + 2 * pad) - pad - 0.5) / (h - 1)] as const;
}

describe('T06 UV orientation and fit', () => {
  const map = buildHeightmap(createSampleCalendar());
  const layout = buildGridLayout(map, computeHeights(map, 3));
  const aspect = layout.width / layout.depth;

  it('puts image top-left on week 0 Sunday and bottom-right on the last Saturday (stretch)', () => {
    const t = imageUvTransform('stretch', 400, 100, 2, aspect);
    const uvOf = (w: number, d: number) => [layout.surfaceUvs[(w * 7 + d) * 2]!, layout.surfaceUvs[(w * 7 + d) * 2 + 1]!] as const;
    // Image v = 1 is the top row of the picture (textures are uploaded with flipY).
    const [u0, v0] = toImage(t, 400, 100, 2, ...uvOf(0, 0));
    expect(u0).toBeCloseTo(0);
    expect(v0).toBeCloseTo(1);
    const [u1, v1] = toImage(t, 400, 100, 2, ...uvOf(map.weeks - 1, 6));
    expect(u1).toBeCloseTo(1);
    expect(v1).toBeCloseTo(0);
    // Left-right is not mirrored: u grows with the week index.
    expect(toImage(t, 400, 100, 2, ...uvOf(10, 3))[0]).toBeLessThan(toImage(t, 400, 100, 2, ...uvOf(20, 3))[0]);
  });

  it('cover keeps the aspect, fills the surface and crops the middle', () => {
    const t = imageUvTransform('cover', 1000, 1000, 2, aspect); // square image, wide surface
    const [u0, v0] = toImage(t, 1000, 1000, 2, 0, 0);
    const [u1, v1] = toImage(t, 1000, 1000, 2, 1, 1);
    expect(u0).toBeCloseTo(0);
    expect(u1).toBeCloseTo(1);
    expect(v0).toBeGreaterThan(0); // cropped top/bottom
    expect(v1).toBeLessThan(1);
    expect((v0 + v1) / 2).toBeCloseTo(0.5); // centred
    // Visible image region has the surface's aspect: (Δu·W) / (Δv·H) = aspect
    expect((u1 - u0) * 1000 / ((v1 - v0) * 1000)).toBeCloseTo(aspect, 1);
  });

  it('contain keeps the aspect and shows the whole image, padding outside', () => {
    const t = imageUvTransform('contain', 1000, 1000, 2, aspect);
    const [u0] = toImage(t, 1000, 1000, 2, 0, 0.5);
    const [u1] = toImage(t, 1000, 1000, 2, 1, 0.5);
    const [, v0] = toImage(t, 1000, 1000, 2, 0.5, 0);
    const [, v1] = toImage(t, 1000, 1000, 2, 0.5, 1);
    expect(v0).toBeCloseTo(0);
    expect(v1).toBeCloseTo(1);
    expect(u0).toBeLessThan(0); // outside the picture → samples the padding
    expect(u1).toBeGreaterThan(1);
    expect((u0 + u1) / 2).toBeCloseTo(0.5);
  });

  it('a wide image under contain is letterboxed top/bottom instead', () => {
    const t = imageUvTransform('contain', 4000, 100, 2, aspect); // 40:1, wider than the surface
    const [, v0] = toImage(t, 4000, 100, 2, 0.5, 0);
    const [u0] = toImage(t, 4000, 100, 2, 0, 0.5);
    expect(u0).toBeCloseTo(0);
    expect(v0).toBeLessThan(0);
  });

  it('falls back to stretch when the surface has no width (single week)', () => {
    expect(imageUvTransform('cover', 10, 10, 2, 0)).toEqual(imageUvTransform('stretch', 10, 10, 2, 0));
  });
});
