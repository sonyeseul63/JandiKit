import { EXPORT_PRESETS, PRESET_SIZES, type ExportPreset } from '../exporter/png';
import { sanitizeSettings, type StudioSettings } from './settings';

export type CameraVector = [number, number, number];
export interface CameraPose { position: CameraVector; target: CameraVector }
export interface DesignOutput {
  format: 'png' | 'gif';
  preset: ExportPreset;
  width: number;
  height: number;
  transparent: boolean;
  motion: 'orbit' | 'swing';
  fps: number;
  frames: number;
}
export const DEFAULT_DESIGN_OUTPUT: DesignOutput = {
  format: 'png', preset: 'readme400', width: 1200, height: 400, transparent: true,
  motion: 'orbit', fps: 12, frames: 48,
};
export interface RenderDesign {
  schemaVersion: 1;
  rendererVersion: 'forest-policy-v1';
  growthVersion: 'soft-v1';
  studio: StudioSettings;
  forestModel: 'kenney' | 'procedural';
  camera: CameraPose | null;
  output: DesignOutput;
}

function vector(value: unknown): value is CameraVector {
  return Array.isArray(value) && value.length === 3 && value.every((n) => Number.isFinite(n) && Math.abs(n) < 100_000);
}

export function parseRenderDesign(raw: unknown): RenderDesign {
  const design = raw as Partial<RenderDesign> | null;
  if (!design || design.schemaVersion !== 1 || design.rendererVersion !== 'forest-policy-v1'
    || design.growthVersion !== 'soft-v1' || !design.studio) {
    throw new Error('Unsupported JandiKit design schema or renderer version.');
  }
  const camera = design.camera;
  if (camera !== null && (!camera || !vector(camera.position) || !vector(camera.target)
    || camera.position.every((value, i) => value === camera.target[i]))) throw new Error('Invalid saved camera.');
  if (design.forestModel !== 'kenney' && design.forestModel !== 'procedural') throw new Error('Invalid plant model source.');
  const output = design.output;
  if (!output || !EXPORT_PRESETS.includes(output.preset) || !['png', 'gif'].includes(output.format)
    || !['orbit', 'swing'].includes(output.motion) || typeof output.transparent !== 'boolean'
    || ![output.width, output.height].every((value) => Number.isInteger(value) && value >= 16 && value <= 4096)
    || !Number.isInteger(output.fps) || output.fps < 1 || output.fps > 30
    || !Number.isInteger(output.frames) || output.frames < 2 || output.frames > 120) {
    throw new Error('Invalid saved output settings.');
  }
  return { ...design, schemaVersion: 1, rendererVersion: 'forest-policy-v1', growthVersion: 'soft-v1',
    studio: sanitizeSettings(design.studio), forestModel: design.forestModel,
    camera: camera === null ? null : { position: [...camera.position], target: [...camera.target] },
    output: { ...output },
  };
}

export function outputWithPreset(output: DesignOutput, preset: ExportPreset): DesignOutput {
  return { ...output, preset, ...(preset === 'view' ? {} : PRESET_SIZES[preset]) };
}
