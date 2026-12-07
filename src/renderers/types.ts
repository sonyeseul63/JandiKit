import type { Intersection, Object3D, Texture } from 'three';
import type { ObservedCell, RenderMode, RenderOptions } from '../core';
import type { PlantModelSource } from '../plants/procedural';
import type { PlantInstance, PlantSpecies } from '../placement/forest';
import type { ContributionGeometry } from '../geometry/contributionGeometry';

/** The user's image as uploaded to the GPU. Owned by ContributionScene. */
export interface SceneImage {
  texture: Texture;
  /** Real picture size in px (the texture adds `pad` px on each side). */
  width: number;
  height: number;
  pad: number;
}

/** What a renderer may read. Everything here is owned by ContributionScene. */
export interface RendererContext {
  geometry: ContributionGeometry;
  options: RenderOptions;
  plantSources?: Record<PlantSpecies, PlantModelSource>;
  /** The user's image, or null if none was chosen. Never dispose it in a renderer. */
  image: SceneImage | null;
}

/**
 * A renderer turns the shared geometry into a styled scene object.
 *
 * Ownership: a renderer owns the materials/textures it creates and disposes
 * only those. Geometry and the user's image texture belong to ContributionScene.
 */
export interface ModeRenderer {
  readonly mode: RenderMode;
  readonly object: Object3D;
  readonly bounds?: { width: number; depth: number; height: number; minY: number };
  resolveHit?(hit: Intersection): PlantInstance | null;
  resolveGroundHit?(hit: Intersection): ObservedCell | null;
  cellPosition?(week: number, day: number): [number, number, number] | null;
  update(options: RenderOptions): void;
  dispose(): void;
}

export type RendererFactory = (ctx: RendererContext) => ModeRenderer;
