import { describe, expect, it } from 'vitest';
import {
  CalendarValidationError,
  calendarStats,
  groupIntoWeeks,
  normalizeWeeks,
  validateCalendar,
  type ContributionCalendar,
} from '../src/core';
import { createSampleCalendar } from '../src/providers/mock';

const week = (from = '2026-11-29', to = '2026-12-05') => createSampleCalendar({ from, to });

function expectInvalid(cal: ContributionCalendar, pattern: RegExp) {
  try {
    validateCalendar(cal);
    expect.unreachable(`expected ${pattern} to be rejected`);
  } catch (e) {
    expect(e).toBeInstanceOf(CalendarValidationError);
    expect((e as CalendarValidationError).code).toBe('invalid');
    expect((e as Error).message).toMatch(pattern);
  }
}

describe('calendar validation', () => {
  it('rejects negative, fractional, NaN and non-number counts', () => {
    for (const count of [-1, 1.5, Number.NaN, '3' as unknown as number]) {
      const cal = week();
      cal.weeks[0]![2]!.count = count;
      expectInvalid(cal, /count/);
    }
  });

  it('rejects wrong week length and wrong weekday slot', () => {
    const short = week();
    short.weeks[0]!.pop();
    expectInvalid(short, /slots/);

    const slot = week();
    slot.weeks[0]![1]!.weekday = 3;
    expectInvalid(slot, /weekday/);
  });

  it('rejects a weekday label that does not match the real date', () => {
    const cal = week();
    // Swap two days so each sits in the slot of its own (wrong) label.
    cal.weeks[0]![1] = { ...cal.weeks[0]![2]!, weekday: 1 };
    expectInvalid(cal, /is not weekday 1/);
  });

  it('rejects malformed and impossible dates', () => {
    const bad = week();
    bad.weeks[0]![3]!.date = '2026-02-30';
    expectInvalid(bad, /Invalid calendar date/);
    const range = { ...week(), from: '12/01/2026' };
    expectInvalid(range, /from/);
  });

  it('rejects duplicate dates, out-of-order weeks and gaps between weeks', () => {
    const two = () => createSampleCalendar({ from: '2026-11-22', to: '2026-12-05' });

    const dup = two();
    dup.weeks[1] = dup.weeks[0]!.map((d) => (d ? { ...d } : d));
    expectInvalid(dup, /consecutive and unique/);

    const swapped = two();
    swapped.weeks.reverse();
    expectInvalid(swapped, /consecutive and unique/);

    const gap = createSampleCalendar({ from: '2026-11-15', to: '2026-12-05' });
    gap.weeks.splice(1, 1); // drop the middle week entirely
    expectInvalid(gap, /consecutive and unique/);
  });

  it('rejects days outside from..to', () => {
    const cal = { ...week(), to: '2026-12-01' };
    expectInvalid(cal, /outside the calendar range/);
  });

  it('allows interior missing days (null) without treating them as 0', () => {
    const cal = week();
    cal.weeks[0]![3] = null;
    expect(() => validateCalendar(cal)).not.toThrow();
    expect(calendarStats(cal).missingDays).toBe(1);
  });

  it('classifies no weeks / no observed days as "empty"', () => {
    for (const weeks of [[], [[null, null, null, null, null, null, null]]]) {
      try {
        validateCalendar({ ...week(), weeks });
        expect.unreachable();
      } catch (e) {
        expect((e as CalendarValidationError).code).toBe('empty');
      }
    }
  });
});

describe('normalizeWeeks', () => {
  it('places partial source weeks into 7 slots by weekday, keeping source order and length', () => {
    const raw = [
      [
        { date: '2026-11-04', count: 1, weekday: 3 },
        { date: '2026-11-05', count: 0, weekday: 4 },
      ],
      [{ date: '2026-11-08', count: 2, weekday: 0 }],
    ];
    // 2026-11-06/07 are absent from the source: they must become null, not 0.
    const cal = normalizeWeeks(raw, { source: 'github', username: 'octo' });
    expect(cal.weeks).toHaveLength(2);
    expect(cal.weeks[0]!.map((d) => d?.count ?? null)).toEqual([null, null, null, 1, 0, null, null]);
    expect(cal.weeks[1]!.map((d) => d?.count ?? null)).toEqual([2, null, null, null, null, null, null]);
    expect(cal.from).toBe('2026-11-04');
    expect(cal.to).toBe('2026-11-08');
    expect(cal.username).toBe('octo');
  });

  it('rejects a source weekday that disagrees with the date', () => {
    expect(() => normalizeWeeks([[{ date: '2026-11-04', count: 1, weekday: 2 }]], { source: 'github' })).toThrow(
      /does not match/,
    );
  });

  it('rejects two days for the same weekday in one week', () => {
    expect(() =>
      normalizeWeeks(
        [
          [
            { date: '2026-11-04', count: 1 },
            { date: '2026-11-11', count: 1 },
          ],
        ],
        { source: 'github' },
      ),
    ).toThrow(/two days/);
  });

  it('reports no days as an "empty" error', () => {
    expect(() => normalizeWeeks([[]], { source: 'github' })).toThrow(
      expect.objectContaining({ code: 'empty' }) as unknown as Error,
    );
  });
});

describe('groupIntoWeeks', () => {
  it('starts a new week on each Sunday', () => {
    const days = ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'].map((date) => ({ date, count: 1 }));
    expect(groupIntoWeeks(days).map((w) => w.length)).toEqual([2, 2]);
  });
});
