import type { ImageFit } from '../core';

/**
 * UV transform (texture.repeat / offset) that fits an image onto the surface.
 *
 *   surface uv (0..1) → image coords (0..1 over the real picture) → texture coords
 *
 *  - stretch: the whole image covers the whole surface.
 *  - cover:   keep the image's aspect, fill the surface, crop the overflow (centred).
 *  - contain: keep the image's aspect, show all of it; the rest of the surface
 *             samples the neutral padding around the picture.
 *
 * The texture is the image plus `pad` px of padding on every side. Image coords
 * 0 and 1 map to the centres of the first and last real pixels, so edge texels
 * never blend with the padding. Image top (v = 1) stays at the top: with the
 * surface UVs this puts it on the Sunday row (far side) and image left on week 0.
 */
export interface UvTransform {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
}

export function imageUvTransform(fit: ImageFit, imageW: number, imageH: number, pad: number, surfaceAspect: number): UvTransform {
  // image coords = uv * scale + (0.5 - 0.5 * scale), per axis
  let scaleX = 1;
  let scaleY = 1;
  const imageAspect = imageW / imageH;
  if (fit !== 'stretch' && surfaceAspect > 0 && Number.isFinite(surfaceAspect)) {
    const r = surfaceAspect / imageAspect;
    if (fit === 'cover') {
      if (r < 1) scaleX = r; // image wider than surface: show the middle horizontally
      else scaleY = 1 / r;
    } else {
      if (r < 1) scaleY = 1 / r; // image wider: letterbox top/bottom
      else scaleX = r;
    }
  }
  const texW = imageW + 2 * pad;
  const texH = imageH + 2 * pad;
  // image coord 0 → (pad + 0.5) / texW, 1 → (pad + imageW - 0.5) / texW
  const spanX = (imageW - 1) / texW;
  const spanY = (imageH - 1) / texH;
  const baseX = (pad + 0.5) / texW;
  const baseY = (pad + 0.5) / texH;
  return {
    repeatX: scaleX * spanX,
    offsetX: baseX + (0.5 - 0.5 * scaleX) * spanX,
    repeatY: scaleY * spanY,
    offsetY: baseY + (0.5 - 0.5 * scaleY) * spanY,
  };
}
