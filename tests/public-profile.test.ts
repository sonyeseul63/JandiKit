import { describe, expect, it } from 'vitest';
import { calendarFromPublicDays, publicProfileYears, recentGitHubRange } from '../src/providers/publicProfile';

describe('public profile calendar', () => {
  it('groups the weekday-major cells, preserves zero and missing days, and filters future days', () => {
    const calendar = calendarFromPublicDays('example', [
      { date: '2026-11-22', label: 'No contributions on November 22nd.' },
      { date: '2026-11-24', label: '1 contribution on November 24th.' },
      { date: '2026-12-01', label: '1,234 contributions on December 1st.' },
      { date: '2026-12-08', label: 'No contributions on December 8th.' },
    ], recentGitHubRange('2026-12-02'));
    expect(calendar).toMatchObject({ username: 'example', source: 'github', from: '2025-12-03', to: '2026-12-02' });
    expect(calendar.weeks.at(-2)?.[0]).toMatchObject({ date: '2026-11-22', count: 0 });
    expect(calendar.weeks.at(-2)?.[2]).toMatchObject({ date: '2026-11-24', count: 1 });
    expect(calendar.weeks.at(-1)?.[0]).toBeNull();
    expect(calendar.weeks.at(-1)?.[2]).toMatchObject({ date: '2026-12-01', count: 1234 });
  });

  it('rejects a page without readable counts', () => {
    expect(() => calendarFromPublicDays('example', [{ date: '2026-12-02', label: 'Level 4' }], recentGitHubRange('2026-12-02')))
      .toThrow('did not return a readable public calendar');
  });

  it('uses the selected range across years and rejects reversed dates', () => {
    const range = { from: '2025-12-30', to: '2026-01-02' };
    expect(publicProfileYears(range)).toEqual([2025, 2026]);
    expect(() => publicProfileYears({ from: range.to, to: range.from })).toThrow('Start date');
    const calendar = calendarFromPublicDays('example', [
      { date: '2025-12-29', label: '99 contributions on December 29th' },
      { date: '2025-12-30', label: '1 contribution on December 30th' },
      { date: '2026-01-02', label: 'No contributions on January 2nd' },
      { date: '2026-01-03', label: '99 contributions on January 3rd' },
    ], range);
    expect(calendar).toMatchObject(range);
    expect(calendar.weeks.flat().filter((day) => day !== null).map((day) => day!.count)).toEqual([1, 0]);
  });
});
