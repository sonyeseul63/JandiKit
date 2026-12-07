import { describe, expect, it } from 'vitest';
import { assertBackground, assertColor, buildHeightmap, computeHeights, DEFAULT_RENDER_OPTIONS, isHexColor, observedCell } from '../src/core';
import { buildGridLayout, nearestObservedCell } from '../src/geometry/grid';
import { createSampleCalendar } from '../src/providers/mock';
import { defaultSettings, LEGACY_SETTINGS_KEY, loadSettings, sanitizeSettings, saveSettings, SETTINGS_KEY } from '../src/studio/settings';
import { ContributionScene } from '../src/viewer/ContributionScene';

describe('F13 nearest real day (inspection)', () => {
  const map = buildHeightmap(createSampleCalendar());
  const layout = buildGridLayout(map, computeHeights(map, 3));

  it('maps each vertex position back to its own cell', () => {
    for (let i = 0; i < map.weeks * 7; i++) {
      const x = layout.surfacePositions[i * 3]!;
      const z = layout.surfacePositions[i * 3 + 2]!;
      const cell = nearestObservedCell(map, x, z);
      if (map.observed[i]) expect(cell).toEqual({ week: Math.floor(i / 7), weekday: i % 7 });
      else expect(cell).toBeNull(); // a missing day is never reported
    }
  });

  it('snaps points between vertices (e.g. on the smoothed surface) to the nearest real day', () => {
    const x = layout.surfacePositions[(10 * 7 + 3) * 3]!;
    const z = layout.surfacePositions[(10 * 7 + 3) * 3 + 2]!;
    expect(nearestObservedCell(map, x + 0.3, z - 0.4)).toEqual({ week: 10, weekday: 3 });
    expect(nearestObservedCell(map, x + 0.6, z)).toEqual({ week: 11, weekday: 3 });
    const day = observedCell(map, 10, 3)!;
    expect(day.count).toBe(map.counts[10 * 7 + 3]);
  });

  it('returns null off the grid or for non-finite input', () => {
    expect(nearestObservedCell(map, -1000, 0)).toBeNull();
    expect(nearestObservedCell(map, 0, 50)).toBeNull();
    expect(nearestObservedCell(map, Number.NaN, 0)).toBeNull();
  });

  it('places the marker at the real (unsmoothed) height of the day', () => {
    const scene = new ContributionScene({ mode: 'ocean', heightScale: 4, smoothing: 0.8 });
    scene.setData(createSampleCalendar());
    const m = scene.heightmap!;
    const peak = m.counts.indexOf(m.maxCount);
    const pos = scene.cellPosition(Math.floor(peak / 7), peak % 7)!;
    expect(pos[1]).toBeCloseTo(4); // real peak, although the smoothed surface is lower
    expect(scene.getBounds()!.height).toBeLessThan(4);
    expect(scene.cellPosition(0, 0)).toBeNull(); // missing first-week day
    scene.setOptions({ heightScale: 2 });
    expect(scene.cellPosition(Math.floor(peak / 7), peak % 7)![1]).toBeCloseTo(2);
  });
});

describe('colours', () => {
  it('accepts #rrggbb and transparent backgrounds only', () => {
    expect(isHexColor('#3fb950')).toBe(true);
    expect(isHexColor('#FFF')).toBe(false);
    expect(() => assertColor('red')).toThrow(RangeError);
    expect(() => assertBackground('transparent')).not.toThrow();
    expect(() => assertBackground('rgba(0,0,0,0)')).toThrow(RangeError);
  });

  it('the scene rejects a bad colour and keeps the old one', () => {
    const scene = new ContributionScene();
    expect(() => scene.setOptions({ color: 'url(javascript:alert(1))' })).toThrow(RangeError);
    expect(scene.getOptions().color).toBe(DEFAULT_RENDER_OPTIONS.color);
  });
});

describe('F12 studio settings persistence (v2)', () => {
  const memory = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      map,
    };
  };

  it('round-trips valid settings, including layout', () => {
    const s = memory();
    const settings = {
      version: 2 as const,
      options: { ...DEFAULT_RENDER_OPTIONS, mode: 'carpet' as const, heightScale: 6.5, smoothing: 0.4, background: 'transparent' },
      layout: { weekSpacing: 0.5, daySpacing: 1.5 },
      autoRotate: true,
    };
    saveSettings(s, settings);
    expect(loadSettings(s)).toEqual(settings);
  });

  it('replaces each invalid field with its default, keeping the valid ones', () => {
    const out = sanitizeSettings({
      options: { mode: 'hologram', heightScale: 99, smoothing: 0.25, color: '#123456', background: 'javascript:', imageFit: 'tile' },
      layout: { weekSpacing: 0.1, daySpacing: 1 },
      autoRotate: 'yes',
    });
    const d = defaultSettings();
    expect(out.options).toEqual({ ...d.options, smoothing: 0.25, color: '#123456' });
    expect(out.layout).toEqual(d.layout); // weekSpacing 0.1 is below the minimum
    expect(out.autoRotate).toBe(false);
  });

  it('migrates legacy wavesll v1 settings once, then removes them', () => {
    const s = memory();
    s.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ options: { ...DEFAULT_RENDER_OPTIONS, mode: 'points', heightScale: 7 }, autoRotate: true }));
    const loaded = loadSettings(s);
    expect(loaded.options.mode).toBe('points');
    expect(loaded.options.heightScale).toBe(7);
    expect(loaded.autoRotate).toBe(true);
    expect(loaded.layout).toEqual(defaultSettings().layout); // v1 had no layout
    expect(s.map.has(LEGACY_SETTINGS_KEY)).toBe(false);
    expect(JSON.parse(s.map.get(SETTINGS_KEY)!).version).toBe(2);
  });

  it('prefers v2 when both versions exist and leaves v1 alone in that case', () => {
    const s = memory();
    saveSettings(s, { ...defaultSettings(), autoRotate: true });
    s.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ options: { mode: 'points' }, autoRotate: false }));
    expect(loadSettings(s).autoRotate).toBe(true);
    expect(loadSettings(s).options.mode).toBe('forest');
  });

  it('never throws on broken or blocked storage', () => {
    const broken = { getItem: () => '{not json', setItem: () => {} };
    expect(loadSettings(broken)).toEqual(defaultSettings());
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadSettings(blocked)).toEqual(defaultSettings());
    expect(() => saveSettings(blocked, defaultSettings())).not.toThrow();
    expect(loadSettings(null)).toEqual(defaultSettings());
  });

  it('stores under the JandiKit key and never stores data or images', () => {
    const s = memory();
    saveSettings(s, defaultSettings());
    expect(SETTINGS_KEY).toBe('jandikit:studio:v2');
    expect([...s.map.keys()]).toEqual([SETTINGS_KEY]);
    expect(Object.keys(JSON.parse(s.map.get(SETTINGS_KEY)!))).toEqual(['version', 'options', 'layout', 'autoRotate']);
  });
});
