import { DoubleSide, Mesh, MeshPhysicalMaterial, RepeatWrapping, NoColorSpace } from 'three';
import { createOceanLevelPixels, texelCentreTransform } from './patterns';
import { toDataTexture } from './textureUtils';
import type { RenderOptions } from '../core';
import type { RendererFactory } from './types';

function createRippleTexture(width: number, depth: number) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * Math.PI * 2 / size;
    const v = y * Math.PI * 2 / size;
    const ripple = 0.65 * Math.sin(u + 2 * v + 0.4 * Math.sin(v)) + 0.35 * Math.sin(3 * u - v);
    const offset = (y * size + x) * 4;
    data.fill(Math.round(127 + 120 * ripple), offset, offset + 3);
    data[offset + 3] = 255;
  }
  const texture = toDataTexture({ width: size, height: size, data });
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(width / 3, depth / 3);
  return texture;
}

/** Owns the water material, count colors and the Art-mode ripple texture. */
export const createOceanRenderer: RendererFactory = ({ geometry, options }) => {
  const map = geometry.map;
  const levels = toDataTexture(createOceanLevelPixels(map), false);
  const t = texelCentreTransform(map.weeks, map.days);
  levels.repeat.set(t.repeatX, t.repeatY);
  levels.offset.set(t.offsetX, t.offsetY);

  const ripples = createRippleTexture(geometry.layout.width, geometry.layout.depth);
  const material = new MeshPhysicalMaterial({
    map: levels,
    roughness: 0.28,
    metalness: 0.1,
    side: DoubleSide,
  });
  const object = new Mesh(geometry.surface, material);
  object.name = 'jandikit-ocean';
  function update(opts: RenderOptions) {
    const art = opts.expression === 'art' && opts.styleStrength > 0;
    const bumpMap = art ? ripples : null;
    if (material.bumpMap !== bumpMap) material.needsUpdate = true;
    material.bumpMap = bumpMap;
    material.bumpScale = opts.styleStrength * 0.13;
    material.clearcoat = art ? 0.7 : 0;
    material.clearcoatRoughness = 0.22;
    material.roughness = art ? 0.23 : 0.28;
  }
  update(options);
  return {
    mode: 'ocean',
    object,
    update,
    dispose() {
      material.dispose();
      levels.dispose();
      ripples.dispose();
    },
  };
};
