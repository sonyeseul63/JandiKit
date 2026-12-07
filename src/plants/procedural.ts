import {
  BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom, PLANT_CATALOG } from '../core';
import type { PlantSpecies } from '../placement/forest';

export interface PlantPart {
  material: 'bark' | 'foliage';
  geometry: BufferGeometry;
}

export interface PlantModelSource {
  build(variant: number): PlantPart[];
}

function paint(source: BufferGeometry, color: string, shade: (i: number) => number): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  if (geometry !== source) source.dispose();
  geometry.deleteAttribute('uv');
  const positions = geometry.getAttribute('position');
  const rgb = new Color(color);
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const light = shade(i);
    colors.set([rgb.r * light, rgb.g * light, rgb.b * light], i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function branch(a: Vector3, b: Vector3, base: number, tip: number, color: string, birch = false) {
  const delta = b.clone().sub(a);
  const tube = new CylinderGeometry(tip, base, delta.length(), 4, birch && base > 0.03 ? 2 : 1, true);
  const pos = tube.getAttribute('position');
  const painted = paint(tube, color, (i) => {
    const source = tube.index?.getX(i) ?? i;
    const y = pos.getY(source);
    const x = pos.getX(source);
    return birch && Math.sin(y * 82 + x * 26) > 0.61 ? 0.19 : 0.83 + 0.12 * Math.cos(x * 40);
  });
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  return painted.applyQuaternion(rotation).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

function crown(x: number, y: number, z: number, radius: number, color: string, variation: number) {
  const geometry = new IcosahedronGeometry(1, 0);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    const r = radius * (0.87 + 0.15 * Math.sin(px * 9 + py * 7 + pz * 5 + variation));
    pos.setXYZ(i, px * r, py * r * 0.81, pz * r);
  }
  geometry.computeVertexNormals();
  return paint(geometry, color, (i) => 0.66 + 0.30 * (pos.getY(i) / radius + 1) / 2)
    .translate(x, y, z);
}

function blade(angle: number, height: number, reach: number, width: number, baseY = 0, segments = 4) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const forward = reach * t ** 1.4;
    const y = baseY + height * (1.6 * t - 0.6 * t * t);
    const half = width * (1 - t) * (0.5 + Math.sin(t * Math.PI) * 0.5);
    const x = forward * Math.cos(angle), z = forward * Math.sin(angle);
    points.push([x - half * Math.sin(angle), y, z + half * Math.cos(angle)]);
    points.push([x + half * Math.sin(angle), y, z - half * Math.cos(angle)]);
  }
  const vertices = [];
  for (let i = 0; i < segments * 2; i += 2) {
    for (const j of [i, i + 2, i + 1, i + 1, i + 2, i + 3]) vertices.push(...points[j]!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return paint(geometry, baseY === 0 ? '#649047' : '#89a953', (i) => 0.62 + 0.34 * i / (segments * 6));
}

function needleTier(y: number, radius: number, rise: number, phase: number) {
  const rings = 9;
  const vertices: number[] = [];
  const point = (i: number, t: number) => {
    const a = phase + i * Math.PI * 2 / rings + t * 0.24;
    const r = radius * (1 - t) * (0.9 + 0.1 * Math.sin(i * Math.PI * 8 / rings + phase));
    return [Math.cos(a) * r, y + t * rise - (1 - t) * 0.07 * (1 + Math.cos(i * Math.PI * 6 / rings)), Math.sin(a) * r];
  };
  for (let i = 0; i < rings; i++) for (const [lo, hi] of [[0, 0.45], [0.45, 1]] as const) {
    vertices.push(...point(i, lo), ...point(i, hi), ...point(i + 1, lo));
    if (hi < 1) vertices.push(...point(i + 1, lo), ...point(i, hi), ...point(i + 1, hi));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return paint(geometry, '#436c50', (i) => 0.7 + 0.3 * (i % 7) / 7);
}

function build(species: PlantSpecies, variant: number): PlantPart[] {
  const random = createRandom(719 + variant * 97);
  const bark: BufferGeometry[] = [];
  const foliage: BufferGeometry[] = [];
  if (species === 'wildflower') {
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.4;
      const x = Math.cos(angle) * 0.16, z = Math.sin(angle) * 0.16;
      const y = 0.53 + random() * 0.38;
      bark.push(branch(new Vector3(), new Vector3(x, y, z), 0.013, 0.007, '#67864c'));
      for (let petal = 0; petal < 5; petal++) {
        const a = angle + petal * Math.PI * 2 / 5;
        foliage.push(crown(x + Math.cos(a) * 0.05, y, z + Math.sin(a) * 0.05, 0.045, '#e6b249', variant));
      }
      foliage.push(crown(x, y + 0.025, z, 0.035, '#906b36', variant));
    }
  } else if (species === 'shrub') {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + variant;
      const r = i === 0 ? 0 : 0.26;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = (i === 0 ? 0.39 : 0.20) + random() * 0.13;
      foliage.push(crown(x, y, z, 0.19, i % 2 ? '#668a53' : '#839b58', variant + i));
    }
  } else if (species === 'grass' || species === 'fern') {
    const fern = species === 'fern';
    const fronds = fern ? 5 : 7;
    for (let i = 0; i < fronds; i++) {
      const a = i * Math.PI * 2 / fronds + random() * 0.35;
      const h = 0.63 + random() * 0.37;
      const r = (fern ? 0.59 : 0.35) + random() * 0.12;
      foliage.push(blade(a, h, r, fern ? 0.022 : 0.052));
      if (fern) for (let n = 1; n <= 3; n++) {
        const t = n / 5;
        for (const side of [-1, 1]) {
          const leaflet = blade(a + 0.8 * side, 0.1, 0.24 * (1 - t), 0.052, h * (1.6 * t - 0.6 * t * t), 2);
          foliage.push(leaflet.translate(r * t ** 1.4 * Math.cos(a), 0, r * t ** 1.4 * Math.sin(a)));
        }
      }
    }
  } else {
    const birch = species === 'birch';
    const color = birch ? '#dbd5bd' : '#795238';
    const bend = (random() - 0.5) * 0.12;
    const trunk = [new Vector3(), new Vector3(bend, 0.36, 0.015), new Vector3(-bend * 0.4, 0.69, 0), new Vector3(bend, 0.94, -0.035)];
    for (let i = 0; i < 3; i++) bark.push(branch(trunk[i]!, trunk[i + 1]!, 0.058 - i * 0.016, 0.044 - i * 0.017, color, birch));
    const broadleaf = birch || species === 'oak' || species === 'autumn-tree' || species === 'sapling';
    if (broadleaf) {
      const leaves = species === 'autumn-tree' ? ['#a85728', '#db8b36', '#c07029'] :
        species === 'oak' ? ['#537448', '#729255', '#638845'] : ['#709354', '#98a960', '#819e54'];
      const crownScale = species === 'oak' ? 1.4 : species === 'sapling' ? 0.76 : 1;
      for (let i = 0; i < 3; i++) {
        const a = i * 2.4 + random();
        const base = trunk[1]!.clone().lerp(trunk[2]!, i / 5);
        const tip = new Vector3(Math.cos(a) * 0.22, base.y + 0.22, Math.sin(a) * 0.22);
        const fork = tip.clone().lerp(base, 0.35);
        bark.push(branch(base, fork, 0.019, 0.012, color, birch), branch(fork, tip, 0.012, 0.003, color, birch));
        const twig = tip.clone().multiplyScalar(0.75);
        twig.y = tip.y + 0.09;
        bark.push(branch(fork, twig, 0.01, 0.002, color));
        foliage.push(crown(tip.x, tip.y, tip.z, (0.16 + random() * 0.035) * crownScale, leaves[0]!, variant + i));
        if (i === 1) foliage.push(crown(twig.x, twig.y, twig.z, 0.11 * crownScale, leaves[1]!, variant));
      }
      foliage.push(crown(bend, 0.88, 0, 0.15 * crownScale, leaves[2]!, variant));
    } else {
      const fir = species === 'fir';
      const layers = fir ? 6 : 5;
      for (let i = 0; i < layers; i++) {
        foliage.push(needleTier(0.31 + i * (fir ? 0.118 : 0.14), (fir ? 0.30 - i * 0.043 : 0.33 - i * 0.053), 0.33 - i * 0.026, random() * 6));
      }
    }
  }

  const parts: PlantPart[] = [];
  for (const [material, geometries] of [['bark', bark], ['foliage', foliage]] as const) {
    if (geometries.length === 0) continue;
    const geometry = mergeGeometries(geometries)!;
    for (const item of geometries) item.dispose();
    geometry.computeBoundingBox();
    parts.push({ material, geometry });
  }
  const maxY = Math.max(...parts.map(({ geometry }) => geometry.boundingBox!.max.y));
  const baseY = species === 'shrub' ? Math.min(...parts.map(({ geometry }) => geometry.boundingBox!.min.y)) : 0;
  for (const { geometry } of parts) geometry.translate(0, -baseY, 0).scale(1, 1 / (maxY - baseY), 1);
  return parts;
}

export const PLANT_MODELS = Object.fromEntries(
  (Object.keys(PLANT_CATALOG) as PlantSpecies[]).map((species) => [species, { build: (variant: number) => build(species, variant) }]),
) as Record<PlantSpecies, PlantModelSource>;
