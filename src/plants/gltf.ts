import {
  Box3, BufferGeometry, Color, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Vector3, type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_CATALOG, type PlantSpecies } from '../core/forestPalette';
import type { PlantModelSource, PlantPart } from './procedural';

import { GLTF_PLANTS } from './gltfManifest';

// Base hues keep silhouettes distinguishable before Studio applies a shared theme.
const TREE_FOLIAGE_TINTS: Partial<Record<PlantSpecies, string>> = {
  sapling: '#96aa52',
  birch: '#779b63',
  'autumn-tree': '#bd5e2a',
  pine: '#36634d',
  fir: '#426b80',
  oak: '#687636',
};

export interface GltfPlantSet {
  sources: Record<PlantSpecies, PlantModelSource>;
  byteLength: number;
  loadMs: number;
  dispose(): void;
}

/** Bake transforms and the material colors for the untextured Kenney subset.
 * Three's glTF loader uses Y-up. The optional rotation aligns other authored assets.
 */
export function normalizePlantModel(scene: Object3D, radius: number, orientation = new Matrix4(), leafTint = '#52723a'): PlantPart[] {
  const bounds = new Box3();
  const chunks: Record<PlantPart['material'], BufferGeometry[]> = { bark: [], foliage: [] };
  const shade = new Color();
  scene.updateMatrixWorld(true);
  try {
    scene.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      if (Array.isArray(obj.material) || !(obj.material instanceof MeshBasicMaterial || obj.material instanceof MeshStandardMaterial) || obj.material.map) {
        throw new Error('Expected an untextured Kenney mesh with one material per primitive.');
      }
      const material = /wood|bark/i.test(obj.material.name) ? 'bark' : 'foliage';
      const geometry = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      chunks[material].push(geometry);
      geometry.applyMatrix4(obj.matrixWorld).applyMatrix4(orientation);
      for (const key of Object.keys(geometry.attributes)) {
        if (key !== 'position' && key !== 'normal' && key !== 'color') geometry.deleteAttribute(key);
      }
      if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
      const petal = /flower|petal|yellow/i.test(obj.material.name);
      const color = obj.material.color.clone().lerp(new Color(material === 'bark' ? '#65543d' : leafTint), petal ? 0 : 0.84);
      const positions = geometry.getAttribute('position');
      const originalColors = geometry.getAttribute('color');
      const colors = [];
      const point = new Vector3();
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        bounds.expandByPoint(point);
        shade.copy(color);
        if (originalColors) shade.multiply(new Color().fromBufferAttribute(originalColors, i));
        colors.push(shade.r, shade.g, shade.b);
      }
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    });
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height <= 0) throw new Error('Plant model has no usable height.');
    const center = bounds.getCenter(new Vector3());
    const parts: PlantPart[] = [];
    for (const material of ['bark', 'foliage'] as const) {
      if (chunks[material].length === 0) continue;
      const geometry = mergeGeometries(chunks[material]);
      if (!geometry) {
        parts.forEach((part) => part.geometry.dispose());
        throw new Error('Cannot merge plant primitives.');
      }
      geometry.translate(-center.x, -bounds.min.y, -center.z);
      parts.push({ material, geometry });
    }
    let extent = 0;
    for (const { geometry } of parts) {
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        extent = Math.max(extent, Math.hypot(positions.getX(i), positions.getZ(i)));
      }
    }
    const widthScale = extent > 0 ? radius / extent : 1 / height;
    for (const { geometry } of parts) {
      geometry.scale(widthScale, 1 / height, widthScale);
      geometry.computeBoundingBox();
    }
    return parts;
  } finally {
    for (const group of Object.values(chunks)) group.forEach((geometry) => geometry.dispose());
  }
}

export async function loadGltfPlantSet(
  read: (file: string) => Promise<ArrayBuffer>,
): Promise<GltfPlantSet> {
  const start = performance.now();
  const loader = new GLTFLoader();
  const partsBySpecies = new Map<PlantSpecies, PlantPart[]>();
  let byteLength = 0;
  try {
    const results = await Promise.allSettled((Object.keys(GLTF_PLANTS) as PlantSpecies[]).map(async (species) => {
      const data = await read(GLTF_PLANTS[species].file);
      byteLength += data.byteLength;
      const { scene } = await loader.parseAsync(data, '');
      try {
        partsBySpecies.set(species, normalizePlantModel(
          scene, PLANT_CATALOG[species].radius, undefined,
          TREE_FOLIAGE_TINTS[species] ?? '#52723a',
        ));
      } finally {
        scene.traverse((obj) => {
          if (obj instanceof Mesh) {
            obj.geometry.dispose();
            for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) material.dispose();
          }
        });
      }
    }));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    const sources = {} as GltfPlantSet['sources'];
    for (const [species, parts] of partsBySpecies) {
      sources[species] = { build: () => parts.map(({ material, geometry }) => ({ material, geometry: geometry.clone() })) };
    }
    return { sources, byteLength, loadMs: performance.now() - start, dispose };
  } catch (error) {
    dispose();
    throw error;
  }

  function dispose() {
    for (const parts of partsBySpecies.values()) parts.forEach(({ geometry }) => geometry.dispose());
    partsBySpecies.clear();
  }
}
