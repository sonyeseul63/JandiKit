import { createOriginalRenderer } from './original';
import type { RenderMode } from '../core';
import { createCarpetRenderer } from './carpet';
import { createForestRenderer } from './forest';
import { createImageRenderer } from './image';
import { createOceanRenderer } from './ocean';
import { createPointsRenderer } from './points';
import type { RendererFactory } from './types';
import { createWireframeRenderer } from './wireframe';

export type { ModeRenderer, RendererContext, RendererFactory, SceneImage } from './types';

/** Display order and geometry capabilities of the implemented modes. */
export const RENDERERS: Record<RenderMode, {
  label: string;
  capability: 'surface' | 'points' | 'edges' | 'placement';
  create: RendererFactory;
}> = {
  points: { label: 'Points', capability: 'points', create: createPointsRenderer },
  wireframe: { label: 'Wireframe', capability: 'edges', create: createWireframeRenderer },
  ocean: { label: 'Ocean', capability: 'surface', create: createOceanRenderer },
  carpet: { label: 'Carpet', capability: 'surface', create: createCarpetRenderer },
  image: { label: 'Custom Image', capability: 'surface', create: createImageRenderer },
  original: { label: 'Original', capability: 'placement', create: createOriginalRenderer },
  forest: { label: 'Forest', capability: 'placement', create: createForestRenderer },
};

export const AVAILABLE_MODES = Object.keys(RENDERERS) as RenderMode[];

export function isModeAvailable(mode: RenderMode): boolean {
  return Object.prototype.hasOwnProperty.call(RENDERERS, mode);
}
