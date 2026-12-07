import type { PlantInstance } from './forest';

/** Continuous visual fields. These values never replace observations or drive picking. */
export function makeForestInfluence(plants: readonly PlantInstance[]) {
  // Any source within the warped kernel can only be in the current or an
  // adjacent bucket. Bucket size follows the largest actual influence radius.
  const bucketSize = Math.max(1, ...plants.map((plant) => plant.influenceRadius / 0.76));
  const buckets = new Map<string, PlantInstance[]>();
  const bucket = (value: number) => Math.floor(value / bucketSize);
  for (const plant of plants) {
    const key = `${bucket(plant.x)},${bucket(plant.z)}`;
    const group = buckets.get(key);
    if (group) group.push(plant);
    else buckets.set(key, [plant]);
  }
  return (x: number, z: number) => {
    // Bend the falloff with broad terrain variation so adjoining patches form
    // irregular lobes while each source still peaks at its original anchor.
    const xStretch = 1 + 0.18 * Math.sin(1.7 * x + 1.13 * z);
    const zStretch = 1 + 0.24 * Math.cos(1.24 * x - 1.42 * z);
    const column = bucket(x);
    const row = bucket(z);
    let greenness = 0;
    let density = 0;
    for (let u = column - 1; u <= column + 1; u++) {
      for (let v = row - 1; v <= row + 1; v++) {
        const group = buckets.get(`${u},${v}`);
        if (!group) continue;
        for (const plant of group) {
          const dx = (x - plant.x) * xStretch;
          const dz = (z - plant.z) * zStretch;
          const t = (dx * dx + dz * dz) / plant.influenceRadius ** 2;
          if (t >= 1) continue;
          const weight = (1 - t) ** 2;
          greenness += weight * plant.groundGreenness;
          density += weight * plant.grassDensity;
        }
      }
    }
    return {
      groundGreenness: 1 - Math.exp(-greenness * 1.45),
      grassDensity: 1 - Math.exp(-density * 0.92),
    };
  };
}
