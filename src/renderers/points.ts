import { Points, PointsMaterial } from 'three';
import type { RendererFactory } from './types';

/** One point per real observed day (missing days are never drawn). */
export const createPointsRenderer: RendererFactory = ({ geometry, options }) => {
  const cell = Math.min(geometry.spacing.x, geometry.spacing.z);
  const material = new PointsMaterial({ color: options.color, size: 0.45 * cell, sizeAttenuation: true });
  const object = new Points(geometry.points, material);
  object.name = 'jandikit-points';
  return {
    mode: 'points',
    object,
    update(next) {
      material.color.set(next.color);
    },
    dispose() {
      material.dispose();
    },
  };
};
