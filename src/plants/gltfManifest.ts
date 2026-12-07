import type { PlantSpecies } from '../placement/forest';

export const GLTF_PLANTS = {
  grass: { file: 'grass.glb', label: 'Grass' },
  fern: { file: 'plant_flatTall.glb', label: 'Tall leaf plant' },
  birch: { file: 'tree_detailed.glb', label: 'Broadleaf tree' },
  pine: { file: 'tree_pineDefaultA.glb', label: 'Pine' },
  wildflower: { file: 'flower_yellowA.glb', label: 'Yellow wildflower' },
  shrub: { file: 'plant_bush.glb', label: 'Shrub' },
  sapling: { file: 'tree_default.glb', label: 'Sapling' },
  'autumn-tree': { file: 'tree_fat.glb', label: 'Autumn broadleaf' },
  fir: { file: 'tree_pineDefaultB.glb', label: 'Fir-style conifer' },
  oak: { file: 'tree_oak.glb', label: 'Oak' },
} satisfies Record<PlantSpecies, { file: string; label: string }>;

