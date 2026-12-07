import { describe, expect, it } from 'vitest';
import { addDays, CalendarValidationError, validateCalendar, weekdayOf } from '../src/core';
import {
  createSampleCalendar,
  loadSamplePreset,
  SAMPLE_FROM,
  SAMPLE_PRESETS,
  SAMPLE_SEED,
  SAMPLE_TO,
} from '../src/providers/mock';

describe('T01 sample data reproducibility', () => {
  it('produces identical dates and counts for the same seed', () => {
    expect(createSampleCalendar()).toEqual(createSampleCalendar());
    expect(createSampleCalendar({ seed: 7 })).toEqual(createSampleCalendar({ seed: 7 }));
  });

  it('produces different counts for a different seed', () => {
    const a = createSampleCalendar({ seed: SAMPLE_SEED }).weeks.flat().map((d) => d?.count);
    const b = createSampleCalendar({ seed: SAMPLE_SEED + 1 }).weeks.flat().map((d) => d?.count);
    expect(a).not.toEqual(b);
  });

  it('is a valid GitHub-shaped mock year with consecutive dates and matching weekdays', () => {
    const cal = createSampleCalendar();
    expect(() => validateCalendar(cal)).not.toThrow();
    expect(cal.source).toBe('mock');
    expect(cal.from).toBe(SAMPLE_FROM);
    expect(cal.to).toBe(SAMPLE_TO);
    const days = cal.weeks.flat().filter((d) => d !== null);
    expect(days).toHaveLength(365);
    days.forEach((day, i) => {
      expect(day.date).toBe(addDays(SAMPLE_FROM, i));
      expect(day.weekday).toBe(weekdayOf(day.date));
      expect(Number.isInteger(day.count) && day.count >= 0).toBe(true);
    });
    // The sample should contain both empty and busy days.
    expect(days.some((d) => d.count === 0)).toBe(true);
    expect(days.some((d) => d.count > 5)).toBe(true);
  });

  it('does not depend on the local time zone', () => {
    expect(weekdayOf('2025-12-07')).toBe(0);
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });
});

describe('T03 missing days and partial weeks', () => {
  const cal = createSampleCalendar();
  const first = cal.weeks[0]!;
  const last = cal.weeks.at(-1)!;

  it('keeps cells before `from` and after `to` as null', () => {
    const fromDay = weekdayOf(SAMPLE_FROM);
    const toDay = weekdayOf(SAMPLE_TO);
    expect(fromDay).toBeGreaterThan(0); // the sample really starts mid-week
    expect(toDay).toBeLessThan(6); // ...and ends mid-week
    first.forEach((d, i) => (i < fromDay ? expect(d).toBeNull() : expect(d).not.toBeNull()));
    last.forEach((d, i) => (i > toDay ? expect(d).toBeNull() : expect(d).not.toBeNull()));
  });

  it('never fills a missing cell with a count of 0', () => {
    const nulls = cal.weeks.flat().filter((d) => d === null).length;
    const zeros = cal.weeks.flat().filter((d) => d !== null && d.count === 0).length;
    expect(nulls).toBe(cal.weeks.length * 7 - 365);
    expect(zeros).toBeGreaterThan(0);
  });
});

describe('T04 week counts, single week, empty data', () => {
  it.each([
    ['year', 53],
    ['full52', 52],
    ['long54', 54],
    ['singleWeek', 1],
  ] as const)('preset %s has %i week columns (no fixed 52 assumption)', (name, weeks) => {
    const cal = loadSamplePreset(name);
    expect(cal.weeks).toHaveLength(weeks);
    expect(() => validateCalendar(cal)).not.toThrow();
    const range = SAMPLE_PRESETS[name];
    expect(cal.from).toBe(range.from);
    expect(cal.to).toBe(range.to);
  });

  it('reports empty data with an explicit "empty" error instead of a flat plane', () => {
    try {
      loadSamplePreset('empty');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CalendarValidationError);
      expect((e as CalendarValidationError).code).toBe('empty');
    }
  });
});
