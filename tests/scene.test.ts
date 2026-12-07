import { describe, expect, it } from 'vitest';
import { SRGBColorSpace, type BufferGeometry, type Material, type Mesh, type Texture } from 'three';
import { CalendarValidationError, type RenderMode } from '../src/core';
import { createSampleCalendar, loadSamplePreset } from '../src/providers/mock';
import { ContributionScene, DisposedError, ModeUnavailableError } from '../src/viewer/ContributionScene';

function track(target: { addEventListener(type: 'dispose', fn: () => void): void }) {
  const state = { disposed: 0 };
  target.addEventListener('dispose', () => state.disposed++);
  return state;
}

function sharedGeometries(scene: ContributionScene): BufferGeometry[] {
  const g = scene.contributionGeometry!;
  return [g.surface, g.edges, g.points];
}

function activeMaterial(scene: ContributionScene): Material {
  return (scene.root.children[0] as Mesh).material as Material;
}

describe('ContributionScene lifecycle (mode switch resource cleanup)', () => {
  it('disposes only the old renderer material on a mode switch, never the shared geometry', () => {
    const scene = new ContributionScene({ mode: 'ocean' });
    scene.setData(createSampleCalendar());
    const geoms = sharedGeometries(scene).map(track);

    const modes = ['points', 'wireframe', 'carpet', 'image', 'ocean'] as const;
    const materials: Array<{ disposed: number }> = [];
    for (let i = 0; i < 50; i++) {
      materials.push(track(activeMaterial(scene)));
      scene.setOptions({ mode: modes[i % modes.length] });
      expect(scene.root.children).toHaveLength(1);
      expect(scene.mode).toBe(modes[i % modes.length]);
    }
    expect(materials.every((m) => m.disposed === 1)).toBe(true);
    expect(geoms.every((g) => g.disposed === 0)).toBe(true);
    // The current renderer's geometry is the shared one.
    const object = scene.root.children[0] as Mesh;
    expect(sharedGeometries(scene)).toContain(object.geometry);
  });

  it('replaces geometry on setData and disposes the previous one exactly once', () => {
    const scene = new ContributionScene();
    scene.setData(loadSamplePreset('year'));
    const old = sharedGeometries(scene).map(track);
    const oldMaterial = track(activeMaterial(scene));

    scene.setData(loadSamplePreset('long54'));
    expect(old.every((g) => g.disposed === 1)).toBe(true);
    expect(oldMaterial.disposed).toBe(1);
    expect(scene.heightmap!.weeks).toBe(54);
    expect(scene.root.children).toHaveLength(1);
  });

  it('keeps the previous scene intact when new data is rejected', () => {
    const scene = new ContributionScene();
    scene.setData(loadSamplePreset('year'));
    const geoms = sharedGeometries(scene).map(track);
    const bad = createSampleCalendar();
    bad.weeks[3]![2]!.count = -4;

    expect(() => scene.setData(bad)).toThrow(CalendarValidationError);
    expect(geoms.every((g) => g.disposed === 0)).toBe(true);
    expect(scene.heightmap!.weeks).toBe(53);
    expect(scene.root.children).toHaveLength(1);
  });

  it('rejects an unimplemented mode or bad height without changing state', () => {
    const scene = new ContributionScene({ mode: 'points', heightScale: 3 });
    scene.setData(createSampleCalendar());
    expect(() => scene.setOptions({ mode: 'sculpture' as RenderMode })).toThrow(ModeUnavailableError);
    expect(() => scene.setOptions({ heightScale: 11 })).toThrow(RangeError);
    expect(scene.getOptions().mode).toBe('points');
    expect(scene.getOptions().heightScale).toBe(3);
    expect(scene.mode).toBe('points');
  });

  it('applies height changes in place without recreating geometry or material', () => {
    const scene = new ContributionScene();
    scene.setData(createSampleCalendar());
    const geometry = scene.contributionGeometry;
    const material = activeMaterial(scene);
    scene.setOptions({ heightScale: 0 });
    expect(scene.getBounds()!.height).toBe(0);
    scene.setOptions({ heightScale: 7 });
    expect(scene.getBounds()!.height).toBeCloseTo(7);
    expect(scene.contributionGeometry).toBe(geometry);
    expect(activeMaterial(scene)).toBe(material);
  });

  it('dispose() releases everything once and blocks further use', () => {
    const scene = new ContributionScene();
    scene.setData(createSampleCalendar());
    const geoms = sharedGeometries(scene).map(track);
    const material = track(activeMaterial(scene));

    scene.dispose();
    scene.dispose(); // idempotent
    expect(geoms.every((g) => g.disposed === 1)).toBe(true);
    expect(material.disposed).toBe(1);
    expect(scene.root.children).toHaveLength(0);
    expect(() => scene.setData(createSampleCalendar())).toThrow(DisposedError);
    expect(() => scene.setOptions({ mode: 'points' })).toThrow(DisposedError);
  });
});

describe('renderer-owned textures', () => {
  it.each(['ocean', 'carpet', 'image'] as const)('%s disposes its own texture on a mode switch', (mode) => {
    const scene = new ContributionScene({ mode });
    scene.setData(createSampleCalendar());
    const map = (activeMaterial(scene) as Material & { map: Texture }).map;
    expect(map).toBeTruthy();
    const tex = track(map);
    scene.setOptions({ mode: 'points' });
    expect(tex.disposed).toBe(1);
  });
});

describe('user image lifecycle', () => {
  const fakeImage = (w = 4, h = 2, pad = 2) => ({ source: { width: w + 2 * pad, height: h + 2 * pad }, width: w, height: h, pad });

  it('keeps the image texture across mode switches and data changes', () => {
    const scene = new ContributionScene({ mode: 'image' });
    scene.setData(createSampleCalendar());
    scene.setImage(fakeImage());
    const image = scene.imageTexture!;
    const tracked = track(image);
    expect((activeMaterial(scene) as Material & { map: Texture }).map).toBe(image);

    for (const mode of ['points', 'carpet', 'image', 'ocean', 'image'] as const) scene.setOptions({ mode });
    scene.setData(loadSamplePreset('long54'));
    expect(tracked.disposed).toBe(0);
    expect(scene.imageTexture).toBe(image);
    expect((activeMaterial(scene) as Material & { map: Texture }).map).toBe(image);
    expect(image.colorSpace).toBe(SRGBColorSpace);
  });

  it('switches Image mode from the placeholder to the picture and back', () => {
    const scene = new ContributionScene({ mode: 'image' });
    scene.setData(createSampleCalendar());
    expect(scene.root.children[0]!.name).toBe('jandikit-image-placeholder');
    const placeholder = track((activeMaterial(scene) as Material & { map: Texture }).map);

    scene.setImage(fakeImage());
    expect(placeholder.disposed).toBe(1);
    expect(scene.root.children[0]!.name).toBe('jandikit-image');

    const image = track(scene.imageTexture!);
    scene.setImage(null);
    expect(image.disposed).toBe(1);
    expect(scene.root.children[0]!.name).toBe('jandikit-image-placeholder');
  });

  it('disposes the old image on replace and the current one on dispose', () => {
    const scene = new ContributionScene({ mode: 'points' });
    scene.setData(createSampleCalendar());
    scene.setImage(fakeImage());
    const first = track(scene.imageTexture!);
    scene.setImage(fakeImage(8, 8));
    expect(first.disposed).toBe(1);
    const second = track(scene.imageTexture!);
    scene.dispose();
    expect(second.disposed).toBe(1);
  });

  it('rejects an image with no pixels and keeps the current one', () => {
    const scene = new ContributionScene({ mode: 'image' });
    scene.setData(createSampleCalendar());
    scene.setImage(fakeImage());
    const current = scene.imageTexture;
    expect(() => scene.setImage(fakeImage(0, 10))).toThrow(RangeError);
    expect(() => scene.setImage({ ...fakeImage(), pad: 5 })).toThrow(RangeError); // size/pad mismatch
    expect(scene.imageTexture).toBe(current);
  });
});

describe('smoothing in the scene', () => {
  it('rebuilds a surface renderer when smoothing turns on/off, but not a Points renderer', () => {
    const scene = new ContributionScene({ mode: 'ocean' });
    scene.setData(createSampleCalendar());
    const coarse = track(scene.contributionGeometry!.surface);
    const material = track(activeMaterial(scene));

    scene.setOptions({ smoothing: 0.5 });
    expect(coarse.disposed).toBe(1);
    expect(material.disposed).toBe(1);
    const object = scene.root.children[0] as Mesh;
    expect(object.geometry).toBe(scene.contributionGeometry!.surface); // mesh points at the new surface
    expect(scene.contributionGeometry!.isInterpolated).toBe(true);

    // Changing strength keeps the same dense geometry and renderer.
    const dense = scene.contributionGeometry!.surface;
    const denseMaterial = activeMaterial(scene);
    scene.setOptions({ smoothing: 0.9 });
    expect(scene.contributionGeometry!.surface).toBe(dense);
    expect(activeMaterial(scene)).toBe(denseMaterial);

    scene.setOptions({ mode: 'points' });
    const pointsMaterial = track(activeMaterial(scene));
    scene.setOptions({ smoothing: 0 });
    expect(pointsMaterial.disposed).toBe(0); // Points do not use the surface
    expect(scene.contributionGeometry!.isInterpolated).toBe(false);
  });

  it('rejects invalid smoothing and imageFit without changing state', () => {
    const scene = new ContributionScene();
    scene.setData(createSampleCalendar());
    for (const smoothing of [-0.1, 1.01, Number.NaN]) expect(() => scene.setOptions({ smoothing })).toThrow(RangeError);
    expect(() => scene.setOptions({ imageFit: 'tile' as never })).toThrow(RangeError);
    expect(scene.getOptions().smoothing).toBe(0);
    expect(scene.getOptions().imageFit).toBe('stretch');
  });

  it('sets the image texture UV transform for the chosen fit, without rebuilding', () => {
    const scene = new ContributionScene({ mode: 'image' });
    scene.setData(createSampleCalendar());
    scene.setImage({ source: { width: 104, height: 104 }, width: 100, height: 100, pad: 2 });
    const tex = scene.imageTexture!;
    const material = activeMaterial(scene);
    const stretchRepeat = tex.repeat.toArray();
    scene.setOptions({ imageFit: 'cover' });
    expect(activeMaterial(scene)).toBe(material);
    expect(tex.repeat.y).toBeLessThan(stretchRepeat[1]!); // square image on a wide surface: crop vertically
    scene.setOptions({ imageFit: 'contain' });
    expect(tex.repeat.x).toBeGreaterThan(stretchRepeat[0]!); // letterbox left/right
  });
});

describe('Data and Art surfaces', () => {
  it.each(['ocean', 'carpet', 'image'] as const)('keeps raw heights and counts separate from %s art', (mode) => {
    const scene = new ContributionScene({ mode, heightScale: 0 });
    scene.setData(loadSamplePreset('zero'));
    const geometry = scene.contributionGeometry!;
    expect(geometry.surface.boundingBox!.max.y).toBe(0);

    scene.setOptions({ expression: 'art', styleStrength: 1 });
    const art = geometry.surface;
    const bounds = art.boundingBox!;
    expect(geometry.isInterpolated).toBe(true);
    expect(bounds.max.y).toBeGreaterThan(0);
    expect(bounds.min.y).toBeLessThan(0);
    const crest = bounds.max.y;
    const positions = Array.from(art.getAttribute('position').array);
    expect(scene.heightmap!.maxCount).toBe(0);
    expect(scene.cellPosition(5, 3)?.[1]).toBe(scene.surfaceOffset);

    scene.setOptions({ styleStrength: 0.25 });
    expect(geometry.surface).toBe(art);
    expect(art.boundingBox!.max.y).toBeCloseTo(crest * 0.25);
    scene.setOptions({ styleStrength: 1 });
    expect(Array.from(art.getAttribute('position').array)).toEqual(positions);

    scene.setOptions({ expression: 'data' });
    expect(geometry.surface.boundingBox!.max.y).toBe(0);
    expect(geometry.isInterpolated).toBe(false);
    scene.dispose();
  });

  it.each(['carpet', 'image'] as const)('holds %s above its receiver and keeps gaps through layout changes', (mode) => {
    const scene = new ContributionScene({ mode, expression: 'art', styleStrength: 1, smoothing: 0.5 });
    scene.setData(loadSamplePreset('missing'));
    for (const weekSpacing of [1, 0.5, 0.25]) {
      scene.setLayout({ weekSpacing, daySpacing: 1 });
      const surface = scene.contributionGeometry!.surface;
      expect(surface.boundingBox!.min.y + scene.surfaceOffset).toBeGreaterThan(0.85);
      expect(scene.cellPosition(23, 3)).toBeNull();
      expect(scene.getBounds()!.height).toBeCloseTo(surface.boundingBox!.max.y + scene.surfaceOffset);
      const vertices = surface.getAttribute('position');
      const hitIndices = surface.getIndex()!;
      const gapX = (23.5 - (scene.heightmap!.weeks - 1) / 2) * weekSpacing;
      for (let i = 0; i < hitIndices.count; i++) {
        expect(Math.abs(vertices.getX(hitIndices.getX(i)) - gapX)).toBeGreaterThan(weekSpacing * 0.5);
      }
    }
    scene.dispose();
  });
});
