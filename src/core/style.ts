import { createRandom } from './random';
import type { RenderMode, RenderOptions } from './types';

export function isFloatingMode(mode: RenderMode): boolean {
  return mode === 'carpet' || mode === 'image';
}

export function surfaceStyle(options: RenderOptions) {
  const { mode, expression, styleStrength } = options;
  if (expression !== 'art' || styleStrength === 0 || mode === 'points' || mode === 'wireframe' || mode === 'forest' || mode === 'original') return null;
  const random = createRandom(20261202);
  const phase = random() * Math.PI * 2;
  const crossPhase = random() * Math.PI * 2;
  const amplitude = styleStrength * (mode === 'ocean' ? 0.85 : 0.55);
  return {
    amplitude,
    sample(x: number, z: number): number {
      if (mode === 'ocean') {
        const swell = Math.sin(x * 0.83 + z * 0.64 + phase + 0.35 * Math.sin(z + crossPhase));
        const ripple = Math.sin(x * 1.9 - z * 1.32 + crossPhase);
        const cross = Math.sin(x * 0.43 + z * 2.8 + phase);
        return amplitude * (0.7 * swell + 0.22 * ripple + 0.08 * cross);
      }
      const drape = Math.sin(x * 0.62 + phase + 0.55 * Math.sin(z * 0.7 + crossPhase));
      return amplitude * (0.74 * drape + 0.26 * Math.sin(z * 1.12 - x * 0.28 + crossPhase));
    },
  };
}
