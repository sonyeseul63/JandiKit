import { DoubleSide, Mesh, MeshStandardMaterial, type Texture } from 'three';
import type { RenderOptions } from '../core';
import { imageUvTransform } from './imageFit';
import { createPlaceholderPixels } from './patterns';
import { toDataTexture } from './textureUtils';
import type { RendererFactory } from './types';

/**
 * Custom Image: the user's picture fitted (stretch / contain / cover) over the
 * whole surface and draped over the terrain. Height always comes from
 * contributions, never from image brightness. Without an image, a neutral
 * checkerboard is shown.
 *
 * Owns: material, and the placeholder texture if one was created.
 * Does NOT own the user's image texture (ContributionScene does); it only sets
 * that texture's repeat/offset for the current fit while it is the active mode.
 */
export const createImageRenderer: RendererFactory = ({ geometry, image, options }) => {
  const placeholder: Texture | null = image ? null : toDataTexture(createPlaceholderPixels(geometry.map.weeks, geometry.map.days));
  const material = new MeshStandardMaterial({
    map: image?.texture ?? placeholder,
    roughness: 0.75,
    metalness: 0,
    side: DoubleSide,
  });
  const object = new Mesh(geometry.surface, material);
  object.name = image ? 'jandikit-image' : 'jandikit-image-placeholder';

  const applyFit = (opts: RenderOptions) => {
    if (!image) return;
    const { width, depth } = geometry.layout;
    const t = imageUvTransform(opts.imageFit, image.width, image.height, image.pad, depth > 0 ? width / depth : 0);
    image.texture.repeat.set(t.repeatX, t.repeatY);
    image.texture.offset.set(t.offsetX, t.offsetY);
  };
  applyFit(options);

  return {
    mode: 'image',
    object,
    update: applyFit,
    dispose() {
      material.dispose();
      placeholder?.dispose();
    },
  };
};
