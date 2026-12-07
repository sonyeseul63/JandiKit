import { GROUND_PLANT_KINDS, observedCell, PLANT_CATALOG, type GroundPlantKind, type RenderOptions } from '../core';
import { cellX, cellZ, nearestObservedCell } from '../geometry/grid';
import {
  Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D,
} from 'three';
import { grassPlot } from '../placement/grassPlot';
import { placeForest, type PlantInstance } from '../placement/forest';
import { PLANT_MODELS } from '../plants/procedural';
import { makeForestInfluence } from '../placement/forestInfluence';
import { makeForestTerrain, terrainY } from './forestTerrain';
import type { RendererFactory } from './types';

export const createForestRenderer: RendererFactory = ({ geometry, options, plantSources }) => {
  const object = new Group();
  object.name = 'jandikit-forest';
  const dimensions = options.forest;
  const plants = placeForest(geometry.map, geometry.spacing, options.seed, dimensions, options.forestPalette, options.mapping, options.growthHalf);
  const spacing = { x: geometry.spacing.x * dimensions.cellSpacing, z: geometry.spacing.z * dimensions.cellSpacing };
  const cells = new Map(plants.map((plant) => [plant.week * geometry.map.days + plant.weekday, plant]));
  const terrain = makeForestTerrain(geometry, makeForestInfluence(plants), options, plantSources);
  object.add(terrain.group);
  const tint = new Color();
  const broadleafTint = new Color('#e0edad');
  const coniferTint = new Color('#b6d4cb');

  const batches = new Map<string, {
    species: PlantInstance['plantSpecies'];
    variant: number;
    placements: { plant: PlantInstance; x: number; z: number; height: number; width: number; depth: number; angle: number }[];
  }>();
  for (const plant of plants) {
    const models = plant.plantSpecies === 'grass' ? grassPlot(plant, spacing, dimensions.grassDensity) : [{
      species: plant.plantSpecies, x: plant.renderX, z: plant.renderZ, height: plant.plantHeight,
      width: plant.canopyWidth, depth: plant.canopyDepth, angle: plant.rotation,
    }];
    for (const { species, ...model } of models) {
      const key = plantSources ? species : `${species}:${plant.variant}`;
      const placement = { ...model, plant: species === plant.plantSpecies ? plant : { ...plant, plantSpecies: species } };
      const batch = batches.get(key);
      if (batch) batch.placements.push(placement);
      else batches.set(key, { species, variant: plant.variant, placements: [placement] });
    }
  }
  const materials = {
    bark: new MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
    foliage: new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide, emissive: '#27341c', emissiveIntensity: 0.16 }),
  };
  const treeMaterials = { bark: materials.bark.clone(), foliage: materials.foliage.clone() };
  const groundMaterials = {
    grass: materials.foliage.clone(), flower: materials.foliage.clone(), shrub: materials.foliage.clone(),
  };
  function update(next: RenderOptions) {
    for (const kind of GROUND_PLANT_KINDS) {
      const appearance = next.groundPlantAppearance[kind];
      groundMaterials[kind].color.set(appearance.tint);
      groundMaterials[kind].roughness = next.plantFinish ?? appearance.roughness;
    }
    terrain.updateVegetation(next.groundPlantAppearance, next.plantFinish);
    materials.bark.roughness = next.plantFinish ?? 0.96;
    treeMaterials.bark.color.set(next.treeBarkTint);
    treeMaterials.foliage.color.set(next.treeLeafTint);
    treeMaterials.bark.roughness = next.plantFinish ?? Math.min(1, next.treeRoughness + 0.08);
    treeMaterials.foliage.roughness = next.plantFinish ?? next.treeRoughness;
  }
  update(options);
  const instances = new Map<InstancedMesh, PlantInstance[]>();
  const transform = new Object3D();
  const span = new Matrix4();
  for (const { species, variant, placements } of batches.values()) {
    const { radius: sourceRadius, woody } = PLANT_CATALOG[species];
    const dates = placements.map(({ plant }) => plant);
    for (const part of (plantSources ?? PLANT_MODELS)[species].build(variant)) {
      const kind: GroundPlantKind = species === 'grass' ? 'grass' : species === 'wildflower' ? 'flower' : 'shrub';
      const material = woody ? treeMaterials[part.material]
        : part.material === 'foliage' ? groundMaterials[kind] : materials.bark;
      const mesh = new InstancedMesh(part.geometry, material, placements.length);
      mesh.name = `${species}-${variant}-${part.material}`;
      mesh.castShadow = woody && species !== 'sapling';
      placements.forEach(({ plant, x, z, height, width, depth, angle }, index) => {
        transform.rotation.y = angle;
        transform.scale.set(1, height, 1);
        transform.updateMatrix();
        span.makeScale(width / (2 * sourceRadius), 1, depth / (2 * sourceRadius));
        transform.matrix.premultiply(span).setPosition(x, terrainY(x, z) - (species === 'grass' || species === 'wildflower' ? 0.01 : 0.02), z);
        mesh.setMatrixAt(index, transform.matrix);
        tint.setScalar(plant.tint);
        if (!plantSources && part.material === 'foliage' && species === 'birch') tint.multiply(broadleafTint);
        if (!plantSources && part.material === 'foliage' && species === 'pine') tint.multiply(coniferTint);
        mesh.setColorAt(index, tint);
      });
      mesh.computeBoundingSphere();
      object.add(mesh);
      instances.set(mesh, dates);
    }
  }

  const bounds = { width: terrain.width, depth: terrain.depth, minY: terrain.minY, height: 0.17 };
  for (const { placements } of batches.values()) {
    for (const { x, z, width, depth, height } of placements) {
      bounds.width = Math.max(bounds.width, 2 * Math.abs(x) + width);
      bounds.depth = Math.max(bounds.depth, 2 * Math.abs(z) + depth);
      bounds.height = Math.max(bounds.height, terrainY(x, z) + height);
    }
  }
  return {
    mode: 'forest',
    object,
    bounds,
    resolveHit(hit) {
      if (hit.instanceId === undefined) return null;
      return instances.get(hit.object as InstancedMesh)?.[hit.instanceId] ?? null;
    },
    resolveGroundHit(hit) {
      if (hit.object !== terrain.surface) return null;
      const cell = nearestObservedCell(geometry.map, hit.point.x, hit.point.z, spacing);
      return cell ? observedCell(geometry.map, cell.week, cell.weekday) : null;
    },
    cellPosition(week, day) {
      const plant = cells.get(week * geometry.map.days + day);
      if (plant) return [plant.renderX, plant.plantHeight + terrainY(plant.renderX, plant.renderZ) - (plant.plantSpecies === 'grass' ? 0.01 : 0.02), plant.renderZ];
      const x = cellX(week, geometry.map.weeks, spacing);
      const z = cellZ(day, geometry.map.days, spacing);
      return [x, terrainY(x, z) + 0.025, z];
    },
    update,
    dispose() {
      terrain.dispose();
      for (const mesh of instances.keys()) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      materials.bark.dispose();
      materials.foliage.dispose();
      treeMaterials.bark.dispose();
      treeMaterials.foliage.dispose();
      for (const material of Object.values(groundMaterials)) material.dispose();
    },
  };
};
