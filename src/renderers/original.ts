import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three';
import { ABSOLUTE_CUTS, levelFor, observedCell, sourceLevel, type ObservedCell } from '../core';
import { cellX, cellZ } from '../geometry/grid';
import type { RendererFactory } from './types';

const GITHUB_GREEN = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'] as const;

export const createOriginalRenderer: RendererFactory = ({ geometry: { map, spacing } }) => {
  const tiles = new PlaneGeometry(spacing.x * 0.85, spacing.z * 0.85).rotateX(-Math.PI / 2);
  const material = new MeshBasicMaterial();
  const days: ObservedCell[] = [];
  const mesh = new InstancedMesh(tiles, material, map.observed.reduce((sum, observed) => sum + observed, 0));
  mesh.name = 'jandikit-original';
  const matrix = new Matrix4();
  const color = new Color();
  for (let week = 0; week < map.weeks; week++) for (let day = 0; day < map.days; day++) {
    const observed = observedCell(map, week, day);
    if (!observed) continue;
    const idx = week * map.days + day;
    mesh.setMatrixAt(days.length, matrix.makeTranslation(cellX(week, map.weeks, spacing), 0, cellZ(day, map.days, spacing)));
    mesh.setColorAt(days.length, color.set(map.colors[idx] ?? GITHUB_GREEN[sourceLevel(map, week, day) ?? levelFor(observed.count, ABSOLUTE_CUTS)]));
    days.push(observed);
  }
  return {
    mode: 'original',
    object: mesh,
    bounds: { width: map.weeks * spacing.x, depth: map.days * spacing.z, height: 0, minY: 0 },
    resolveGroundHit: (hit) => hit.object === mesh && hit.instanceId !== undefined ? days[hit.instanceId] ?? null : null,
    cellPosition: (week, day) => [cellX(week, map.weeks, spacing), 0.05, cellZ(day, map.days, spacing)],
    update() {},
    dispose() { mesh.dispose(); tiles.dispose(); material.dispose(); },
  };
};
