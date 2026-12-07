import { LineBasicMaterial, LineSegments } from 'three';
import type { RendererFactory } from './types';

/**
 * Quad-grid wireframe: edges connect horizontally/vertically adjacent observed
 * days only. Triangle diagonals are intentionally NOT drawn, and an edge is
 * never drawn to a missing day.
 */
export const createWireframeRenderer: RendererFactory = ({ geometry, options }) => {
  const material = new LineBasicMaterial({ color: options.color });
  const object = new LineSegments(geometry.edges, material);
  object.name = 'jandikit-wireframe';
  return {
    mode: 'wireframe',
    object,
    update(next) {
      material.color.set(next.color);
    },
    dispose() {
      material.dispose();
    },
  };
};
