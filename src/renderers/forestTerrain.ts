import {
  BufferGeometry, Color, DoubleSide, DodecahedronGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh,
  MeshStandardMaterial, Object3D, PlaneGeometry,
} from 'three';
import { createRandom, type GroundPlantAppearance, type RenderOptions } from '../core';
import type { PlantModelSource } from '../plants/procedural';
import type { PlantSpecies } from '../placement/forest';
import type { makeForestInfluence } from '../placement/forestInfluence';
import { cellX, cellZ, nearestObservedCell } from '../geometry/grid';
import type { ContributionGeometry } from '../geometry/contributionGeometry';

export function terrainY(x: number, z: number): number {
  return 0.09 * Math.sin(0.65 * x + 0.8 * z)
    + 0.045 * Math.cos(1.4 * x - 1.2 * z)
    + 0.028 * Math.sin(2.8 * x + z);
}

export function makeForestTerrain(
  data: ContributionGeometry,
  influenceAt: ReturnType<typeof makeForestInfluence>,
  options: RenderOptions,
  modelSources?: Record<PlantSpecies, PlantModelSource>,
) {
  const dimensions = options.forest;
  const group = new Group();
  group.name = 'forest-environment';
  const halfX = (data.layout.width + data.spacing.x) * dimensions.cellSpacing / 2;
  const halfZ = (data.layout.depth + data.spacing.z) * dimensions.cellSpacing / 2;
  const rim = 0.85;
  const width = 2 * (halfX + rim);
  const depth = 2 * (halfZ + rim);
  const cols = Math.max(data.map.weeks, Math.min(120, Math.ceil(width * 4)));
  const rows = Math.max(data.map.days, Math.ceil(depth * 4));
  const top = new PlaneGeometry(width, depth, cols, rows).rotateX(-Math.PI / 2);
  const points = top.getAttribute('position');
  const color = new Color();
  const moss = new Color('#48623b');
  const meadow = new Color('#8a9e5a');
  const dirt = new Color(options.soilColor);
  const baseSoil = new Color('#81644d'); // Reference used to author the trail and edge shades.
  const soilShade = (original: string) => {
    const shade = new Color(original);
    shade.multiply(new Color().setRGB(dirt.r / baseSoil.r, dirt.g / baseSoil.g, dirt.b / baseSoil.b));
    shade.r = Math.min(1, shade.r);
    shade.g = Math.min(1, shade.g);
    shade.b = Math.min(1, shade.b);
    return shade;
  };
  const wornSoil = soilShade('#b79a70');
  const trailAt = (x: number, z: number) => {
    const distance = Math.abs(z - (halfZ * 0.48 + Math.sin(x * 0.49) * 0.57 + Math.sin(x * 0.18) * 0.38));
    return Math.max(0, 1 - distance / 0.48) ** 2;
  };
  const side = soilShade('#594638');
  const base = soilShade('#302c26');
  const colors: number[] = [];
  const spacing = { x: data.spacing.x * dimensions.cellSpacing, z: data.spacing.z * dimensions.cellSpacing };
  const isActive = (x: number, z: number) => {
    const cell = nearestObservedCell(data.map, x, z, spacing);
    return cell ? data.map.counts[cell.week * data.map.days + cell.weekday]! > 0 : false;
  };
  for (let i = 0; i < points.count; i++) {
    let x = points.getX(i), z = points.getZ(i);
    const curve = (Math.max(0, Math.abs(x) - halfX) / rim) * (Math.max(0, Math.abs(z) - halfZ) / rim);
    x -= Math.sign(x) * curve * rim * 0.37;
    z -= Math.sign(z) * curve * rim * 0.37;
    const patch = Math.sin(x * 0.75 + z * 1.1) * Math.cos(z * 0.85 - x * 0.32);
    const grain = Math.sin(x * 8.4 + z * 5.2) * Math.cos(x * 3.4 - z * 6.2);
    const margin = Math.max(0, Math.abs(x) - halfX, Math.abs(z) - halfZ) / rim;
    points.setXYZ(i, x, terrainY(x, z) - margin * margin * 0.11, z);
    const { groundGreenness } = influenceAt(x, z);
    const vegetation = Math.min(1, groundGreenness * (isActive(x, z) ? 1 : 0.22) * (0.76 + patch * 0.27) * (1 - trailAt(x, z) * 0.8));
    color.copy(dirt).lerp(wornSoil, 0.17 + grain * 0.10 + trailAt(x, z) * 0.49);
    color.lerp(meadow, Math.min(1, vegetation * 1.75));
    color.lerp(moss, Math.max(0, (vegetation - 0.38) * 1.25 + grain * vegetation * 0.22));
    color.lerp(dirt, Math.min(0.85, margin * 0.76));
    colors.push(color.r, color.g, color.b);
  }
  top.setAttribute('color', new Float32BufferAttribute(colors, 3));
  top.computeVertexNormals();
  const surfaceMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1, shadowSide: DoubleSide });
  const surface = new Mesh(top, surfaceMaterial);
  surface.receiveShadow = true;
  surface.castShadow = true;
  surface.name = 'forest-soil';
  group.add(surface);

  const ring = [];
  for (let x = 0; x < cols; x++) ring.push(x);
  for (let z = 0; z < rows; z++) ring.push(z * (cols + 1) + cols);
  for (let x = cols; x > 0; x--) ring.push(rows * (cols + 1) + x);
  for (let z = rows; z > 0; z--) ring.push(z * (cols + 1));
  const wallPositions: number[] = [];
  const wallColors: number[] = [];
  const wallIndices: number[] = [];
  for (let layer = 0; layer < 3; layer++) {
    ring.forEach((index, i) => {
      const x = points.getX(index), z = points.getZ(index);
      const factor = [1, 0.988, 0.951][layer]!;
      const y = layer === 0 ? points.getY(index) : layer === 1 ? -0.33 + 0.035 * Math.cos(i * 0.9) : -0.67;
      wallPositions.push(x * factor, y, z * factor);
      color.copy(layer === 2 ? base : side).lerp(dirt, (0.5 + 0.5 * Math.sin(i * 0.72)) * 0.27);
      wallColors.push(color.r, color.g, color.b);
      if (layer === 2) return;
      const a = layer * ring.length + i;
      const b = layer * ring.length + (i + 1) % ring.length;
      wallIndices.push(a, b, a + ring.length, b, b + ring.length, a + ring.length);
    });
  }
  const wall = new BufferGeometry();
  wall.setIndex(wallIndices);
  wall.setAttribute('position', new Float32BufferAttribute(wallPositions, 3));
  wall.setAttribute('color', new Float32BufferAttribute(wallColors, 3));
  wall.computeVertexNormals();
  const sides = new Mesh(wall, surfaceMaterial);
  sides.castShadow = true;
  sides.raycast = () => {};
  group.add(sides);

  const rockGeometry = new DodecahedronGeometry(1);
  const rockMaterial = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const rockCount = Math.min(36, Math.max(12, Math.round(width * 1.3)));
  const rocks = new InstancedMesh(rockGeometry, rockMaterial, rockCount);
  rocks.raycast = () => {};
  rocks.receiveShadow = true;
  const random = createRandom(options.seed ^ 61712);
  const transform = new Object3D();
  for (let i = 0; i < rockCount; i++) {
    const x = (random() * 2 - 1) * halfX;
    const z = (i % 2 ? 1 : -1) * (halfZ + 0.08 + random() * 0.28);
    const scale = (0.08 + random() ** 1.8 * 0.42) * Math.min(1, dimensions.cellSpacing ** 0.75);
    transform.position.set(x, terrainY(x, z), z);
    transform.rotation.set(random(), random() * 6, random());
    transform.scale.set(scale, scale * 0.57, scale * 0.79);
    transform.updateMatrix();
    rocks.setMatrixAt(i, transform.matrix);
    rocks.setColorAt(i, color.set(i % 3 ? '#8d8671' : '#a9a48a'));
  }
  group.add(rocks);

  const coverMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide });
  const shrubMaterial = coverMaterial.clone();
  function updateVegetation(appearance: GroundPlantAppearance, finish: number | null) {
    coverMaterial.color.set(appearance.grass.tint);
    coverMaterial.roughness = finish ?? Math.min(1, appearance.grass.roughness + 0.07);
    shrubMaterial.color.set(appearance.shrub.tint);
    shrubMaterial.roughness = finish ?? Math.min(1, appearance.shrub.roughness + 0.07);
  }
  const cover = modelSources?.grass.build(0).map((part) => part.geometry) ?? [makeGrassGeometry()];
  const shrubs = modelSources?.fern.build(0).map((part) => part.geometry) ?? [];
  function fitToActiveCell(x: number, z: number, size: number, modelRadius: number) {
    const cell = nearestObservedCell(data.map, x, z, spacing);
    if (!cell || data.map.counts[cell.week * data.map.days + cell.weekday]! <= 0) return 0;
    const roomX = spacing.x * 0.5 - Math.abs(x - cellX(cell.week, data.map.weeks, spacing));
    const roomZ = spacing.z * 0.5 - Math.abs(z - cellZ(cell.weekday, data.map.days, spacing));
    return Math.min(size, Math.min(roomX, roomZ) * 0.98 / modelRadius);
  }

  const grassPatches: { x: number; z: number; size: number; angle: number }[] = [];
  const shrubPatches: typeof grassPatches = [];
  const candidates = Math.min(1250, Math.ceil(width * depth * 6));
  for (let i = 0; i < candidates; i++) {
    const x = (random() * 2 - 1) * (halfX + 0.42);
    const z = (random() * 2 - 1) * (halfZ + 0.42);
    const { grassDensity } = influenceAt(x, z);
    const cluster = 0.55 + 0.45 * Math.sin(2.2 * x - 0.8 * z) * Math.cos(1.8 * z + x * 0.71);
    const probability = (0.012 + Math.min(grassDensity, 0.8) ** 1.16 * (0.32 + 0.45 * cluster)) * (1 - trailAt(x, z) * 0.94);
    if (random() >= probability) continue;
    const point = { x, z, size: (0.07 + random() * 0.08) * (1 + grassDensity * 0.70), angle: random() * 2 * Math.PI };
    grassPatches.push(point);
    if (grassDensity > 0.55 && shrubPatches.length < 33 && random() < 0.08) {
      shrubPatches.push({ ...point, size: 0.18 + random() * 0.19 });
    }
  }

  const vegetation: InstancedMesh[] = [];
  for (const [name, geometries, patches] of [
    ['influence-grass', cover, grassPatches], ['influence-shrubs', shrubs, shrubPatches],
  ] as const) {
    for (const geometry of geometries) {
      const positions = geometry.getAttribute('position');
      let radius = 0;
      for (let i = 0; i < positions.count; i++) radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getZ(i)));
      const visible = patches.map((patch) => ({
        ...patch, size: fitToActiveCell(patch.x, patch.z, patch.size, radius),
      })).filter((patch) => patch.size >= 0.035);
      if (visible.length === 0) continue;
      const mesh = new InstancedMesh(geometry, name === 'influence-grass' ? coverMaterial : shrubMaterial, visible.length);
      mesh.name = name;
      mesh.raycast = () => {};
      mesh.receiveShadow = true;
      visible.forEach(({ x, z, size, angle }, index) => {
        transform.position.set(x, terrainY(x, z) - 0.027, z);
        transform.rotation.set(0, angle, 0);
        transform.scale.setScalar(size);
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
        mesh.setColorAt(index, color.setScalar(0.8 + (index % 7) * 0.043));
      });
      vegetation.push(mesh);
      group.add(mesh);
    }
  }

  return {
    group, surface, width, depth, minY: -0.67, updateVegetation,
    dispose() {
      top.dispose();
      wall.dispose();
      surfaceMaterial.dispose();
      rockGeometry.dispose();
      rockMaterial.dispose();
      rocks.dispose();
      for (const geometry of [...cover, ...shrubs]) geometry.dispose();
      coverMaterial.dispose();
      shrubMaterial.dispose();
      for (const mesh of vegetation) mesh.dispose();
    },
  };
}


function makeGrassGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute([
    -0.23, 0, 0, 0.21, 0, 0, -0.30, 1.0, 0.28,
    0, 0, -0.23, 0, 0, 0.18, 0.41, 0.79, -0.11,
    -0.16, 0, 0, 0.11, 0, 0.14, 0.41, 0.51, 0.41,
  ], 3);
  const yellowGreen = new Color('#8e9f62');
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', new Float32BufferAttribute(
    Array.from({ length: positions.count }, () => yellowGreen.toArray()).flat(), 3,
  ));
  geometry.computeVertexNormals();
  return geometry;
}
