import { ClampToEdgeWrapping, DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import { createCarpetEdge } from './carpetEdge';
import { createCarpetPixels } from './patterns';
import { toDataTexture } from './textureUtils';
import type { RendererFactory } from './types';

/**
 * Carpet: a self-generated woven rug pattern (no third-party asset) UV-mapped
 * over the whole surface, so it drapes over the contribution terrain.
 * Owns: material + pattern texture.
 */
export const createCarpetRenderer: RendererFactory = ({ geometry }) => {
  const pattern = toDataTexture(createCarpetPixels(geometry.map.weeks, geometry.map.days));
  pattern.wrapS = ClampToEdgeWrapping;
  pattern.wrapT = ClampToEdgeWrapping;
  const material = new MeshStandardMaterial({ map: pattern, roughness: 0.95, metalness: 0, side: DoubleSide });
  const object = new Mesh(geometry.surface, material);
  object.name = 'jandikit-carpet';
  const edge = createCarpetEdge(geometry.surface);
  object.add(edge.mesh);
  return {
    mode: 'carpet',
    object,
    update: edge.update,
    dispose() {
      edge.dispose();
      material.dispose();
      pattern.dispose();
    },
  };
};
