import type { GridSpacing } from '../geometry/grid';
import type { PlantInstance } from './forest';

const GRASS_SLOTS = [
  [0, 0], [-0.30, -0.30], [0.30, 0.30], [0.30, -0.30], [-0.30, 0.30],
  [0, -0.34], [0, 0.34], [-0.34, 0], [0.34, 0],
  [-0.15, -0.14], [0.16, 0.14], [0.15, -0.14], [-0.16, 0.14],
] as const;

/** Each offset remains inside the date represented by the central tuft. */
export function grassPlot(plant: PlantInstance, spacing: GridSpacing, density: number) {
  const grassGrade = Math.min(plant.count, 3);
  const count = Math.min(GRASS_SLOTS.length, Math.round(5 * density) + 2 * (grassGrade - 1));
  const flipX = Math.cos(plant.rotation) < 0 ? -1 : 1;
  const flipZ = Math.sin(plant.rotation) < 0 ? -1 : 1;
  return GRASS_SLOTS.slice(0, count).map(([u, v], i) => {
    const x = u * flipX;
    const z = v * flipZ;
    return {
      species: i > 0 && i < grassGrade ? 'wildflower' as const : 'grass' as const,
      x: plant.x + x * spacing.x,
      z: plant.z + z * spacing.z,
      height: plant.plantHeight * (i === 0 ? 1 : 0.82 + 0.16 * ((i * 7) % 11) / 10),
      width: Math.min(spacing.x * (0.98 - 2 * Math.abs(x)), spacing.x * 0.43),
      depth: Math.min(spacing.z * (0.98 - 2 * Math.abs(z)), spacing.z * 0.43, 0.36),
      angle: plant.rotation + i * 2.4,
    };
  });
}
