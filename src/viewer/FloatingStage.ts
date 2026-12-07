import { Color, Mesh, MeshStandardMaterial, PlaneGeometry, type DirectionalLight } from 'three';
import type { SceneBounds } from './ContributionScene';

/** Owns the receiver; the Viewer owns the shared sun and its shadow map. */
export class FloatingStage {
  readonly ground = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ roughness: 1 }));
  private readonly background = new Color();
  private readonly floorTint = new Color('#586477');

  constructor() {
    this.ground.name = 'jandikit-floating-ground';
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.visible = false;
  }

  update(bounds: SceneBounds | null, background: string, sun: DirectionalLight): void {
    sun.castShadow = bounds !== null;
    this.ground.visible = bounds !== null && background !== 'transparent';
    if (!bounds) return;
    const { width, depth, height } = bounds;
    const forestFloor = bounds.minY !== undefined;
    this.ground.position.y = forestFloor ? bounds.minY! - 0.06 : 0;
    const radius = Math.max(3, Math.hypot(width / 2, depth / 2, height) + 1);
    sun.position.normalize().multiplyScalar(radius * 2);
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = 0.1;
    camera.far = radius * 4;
    camera.updateProjectionMatrix();
    sun.shadow.needsUpdate = true;
    this.ground.scale.set(width + 8 + height, depth + 8 + height, 1);
    this.ground.material.color.copy(this.background.set(background === 'transparent' ? '#0d1117' : background))
      .lerp(this.floorTint, forestFloor ? 0.38 : 0.18);
  }

  dispose(): void {
    this.ground.geometry.dispose();
    this.ground.material.dispose();
  }
}
