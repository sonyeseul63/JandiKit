import { describe, expect, it } from 'vitest';
import { buildHeightmap, computeHeights, heightFor, observedCell, type ContributionCalendar } from '../src/core';
import { createSampleCalendar, SAMPLE_FROM, SAMPLE_TO } from '../src/providers/mock';

describe('T02 height function', () => {
  it('maps 0 to 0 and maxCount to heightScale', () => {
    expect(heightFor(0, 20, 3)).toBe(0);
    expect(heightFor(20, 20, 3)).toBe(3);
    expect(heightFor(10, 20, 3)).toBeCloseTo(1.5);
  });

  it('is non-decreasing in count and never NaN', () => {
    let prev = -Infinity;
    for (let c = 0; c <= 40; c++) {
      const h = heightFor(c, 40, 7.5);
      expect(Number.isNaN(h)).toBe(false);
      expect(h).toBeGreaterThanOrEqual(prev);
      prev = h;
    }
  });

  it('returns 0 everywhere when maxCount is 0 or heightScale is 0', () => {
    expect(heightFor(0, 0, 3)).toBe(0);
    expect(heightFor(5, 10, 0)).toBe(0);
  });

  it('rejects invalid height scales', () => {
    for (const bad of [-1, 10.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => heightFor(1, 1, bad)).toThrow(RangeError);
    }
  });
});

describe('heightmap', () => {
  const cal = createSampleCalendar();
  const map = buildHeightmap(cal);

  it('keeps raw counts separate from heights (scale never mutates data)', () => {
    const before = Array.from(map.counts);
    computeHeights(map, 10);
    computeHeights(map, 0);
    expect(Array.from(map.counts)).toEqual(before);
  });

  it('produces a flat plane at heightScale 0 and peaks at heightScale', () => {
    expect(Array.from(computeHeights(map, 0)).every((h) => h === 0)).toBe(true);
    const h = computeHeights(map, 4);
    expect(Math.max(...h)).toBeCloseTo(4);
    expect(h.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });

  it('gives every week column its Sunday, including partial weeks', () => {
    expect(map.weekStarts).toHaveLength(map.weeks);
    expect(map.weekStarts[0]! <= SAMPLE_FROM).toBe(true);
    expect(map.weekStarts.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0)).toBe(true);
  });

  it('looks up real cells and returns null for missing or out-of-range cells', () => {
    expect(observedCell(map, 0, 0)).toBeNull(); // before SAMPLE_FROM
    const last = observedCell(map, map.weeks - 1, new Date(`${SAMPLE_TO}T00:00:00Z`).getUTCDay());
    expect(last?.date).toBe(SAMPLE_TO);
    expect(observedCell(map, map.weeks - 1, 6)).toBeNull(); // after SAMPLE_TO
    expect(observedCell(map, -1, 0)).toBeNull();
    expect(observedCell(map, 0, 7)).toBeNull();
  });

  it('T03: keeps a missing day distinct from a real 0', () => {
    const partial: ContributionCalendar = {
      schemaVersion: 1,
      source: 'mock',
      from: '2026-01-01',
      to: '2026-01-02',
      weeks: [
        [null, null, null, null, { date: '2026-01-01', count: 0, weekday: 4 }, { date: '2026-01-02', count: 3, weekday: 5 }, null],
      ],
    };
    const m = buildHeightmap(partial);
    expect(Array.from(m.observed)).toEqual([0, 0, 0, 0, 1, 1, 0]);
    expect(observedCell(m, 0, 4)).toEqual({ week: 0, weekday: 4, date: '2026-01-01', count: 0 });
    expect(observedCell(m, 0, 3)).toBeNull();
  });
});
