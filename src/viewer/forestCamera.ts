import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import type { SceneBounds } from './ContributionScene';

export const FOREST_SUN = [-10, 33, 18] as const;
export const FOREST_ANGLE = [0.58, 0.70, 1] as const;

export function comparisonCamera(bounds: SceneBounds, kind: 'overview' | 'close' | 'readme', width: number, height: number) {
  if (kind === 'readme') return readmeCamera(bounds, width, height);
  const camera = new PerspectiveCamera(40, width / height, 0.05, 500);
  const target = new Vector3(0, kind === 'close' ? 0.32 : 0.4, 0);
  const angle = new Vector3(...FOREST_ANGLE).normalize();
  if (kind === 'close') {
    angle.set(0.58, 0.46, 1).normalize();
    camera.position.copy(target).addScaledVector(angle, 6.3);
  } else {
    const corners: Vector3[] = [];
    for (const x of [-bounds.width / 2, bounds.width / 2]) {
      for (const z of [-bounds.depth / 2, bounds.depth / 2]) {
        for (const y of [bounds.minY ?? 0, bounds.height]) corners.push(new Vector3(x, y, z));
      }
    }
    let near = 1, far = 450;
    for (let i = 0; i < 32; i++) {
      const distance = (near + far) / 2;
      camera.position.copy(target).addScaledVector(angle, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const fits = corners.every((corner) => {
        const p = corner.clone().project(camera);
        return Math.abs(p.x) <= 0.9 && Math.abs(p.y) <= 0.86 && Math.abs(p.z) <= 1;
      });
      if (fits) far = distance;
      else near = distance;
    }
    camera.position.copy(target).addScaledVector(angle, far);
  }
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return { camera, target };
}

function readmeCamera(bounds: SceneBounds, width: number, height: number) {
  const direction = new Vector3(0.09, 0.51, 1).normalize();
  const right = new Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  const target = new Vector3(0, ((bounds.minY ?? 0) + bounds.height) / 2, 0);
  let halfWidth = 0, halfHeight = 0;
  for (const x of [-bounds.width / 2, bounds.width / 2]) for (const z of [-bounds.depth / 2, bounds.depth / 2]) {
    for (const y of [bounds.minY ?? 0, bounds.height]) {
      const offset = new Vector3(x, y, z).sub(target);
      halfWidth = Math.max(halfWidth, Math.abs(offset.dot(right)));
      halfHeight = Math.max(halfHeight, Math.abs(offset.dot(up)));
    }
  }
  const aspect = width / height;
  halfHeight = Math.max(halfHeight / 0.92, halfWidth / 0.94 / aspect);
  halfWidth = halfHeight * aspect;
  const distance = Math.max(10, Math.hypot(bounds.width, bounds.depth, bounds.height) * 1.3);
  const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.05, distance * 3);
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return { camera, target };
}

/** Fit the same distance against every frame, preventing zoom jumps and clipping. */
export function forestAnimationCameras(
  bounds: SceneBounds, motion: 'orbit' | 'swing', frames: number, width: number, height: number,
): PerspectiveCamera[] {
  const target = new Vector3(0, ((bounds.minY ?? 0) + bounds.height) / 2, 0);
  const corners: Vector3[] = [];
  for (const x of [-bounds.width / 2, bounds.width / 2]) for (const z of [-bounds.depth / 2, bounds.depth / 2]) {
    for (const y of [bounds.minY ?? 0, bounds.height]) corners.push(new Vector3(x, y, z).sub(target));
  }
  const directions = Array.from({ length: frames }, (_, i) => {
    const phase = i * 2 * Math.PI / frames;
    const angle = motion === 'orbit' ? 0.16 + phase : 0.16 + Math.sin(phase) * 0.58;
    return new Vector3(Math.sin(angle), 0.56, Math.cos(angle)).normalize();
  });
  const vertical = Math.tan(20 * Math.PI / 180) * 0.90;
  const horizontal = vertical * width / height;
  let distance = 1;
  for (const direction of directions) {
    const right = new Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right);
    for (const corner of corners) {
      distance = Math.max(distance, corner.dot(direction) + Math.max(
        Math.abs(corner.dot(right)) / horizontal, Math.abs(corner.dot(up)) / vertical, 0.1,
      ));
    }
  }
  return directions.map((direction) => {
    const camera = new PerspectiveCamera(40, width / height, 0.05, 10 * distance + 20);
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return camera;
  });
}
