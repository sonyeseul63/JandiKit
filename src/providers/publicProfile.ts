import {
  addDays, isHexColor, normalizeWeeks, type ContributionLevel, parseDate, weekdayOf,
  type ContributionCalendar, type RawContributionDay,
} from '../core';

export interface GitHubDateRange {
  from: string;
  to: string;
}

export function recentGitHubRange(today = new Date().toISOString().slice(0, 10)): GitHubDateRange {
  return { from: addDays(today, -364), to: today };
}

export function publicProfileYears({ from, to }: GitHubDateRange): number[] {
  parseDate(from);
  parseDate(to);
  if (from > to) throw new Error('Start date must be on or before the end date.');
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Exact counts from the public calendar tooltips. Color levels aren't counts. */
export function calendarFromPublicDays(
  login: string,
  cells: Iterable<{ date: string; label: string; level?: string | null; color?: string | null }>,
  { from, to }: GitHubDateRange,
): ContributionCalendar {
  publicProfileYears({ from, to });
  const firstSunday = parseDate(addDays(from, -weekdayOf(from)));
  const weekMs = 7 * 86_400_000;
  const weeks: RawContributionDay[][] = Array.from(
    { length: Math.floor((parseDate(to) - firstSunday) / weekMs) + 1 }, () => [],
  );
  let observed = 0;
  for (const { date, label, level, color } of cells) {
    const dateMs = parseDate(date);
    if (date < from || date > to) continue;
    const match = /^(No|[0-9]+(?:,[0-9]{3})*) contributions?\b/i.exec(label.trim());
    if (!match) continue;
    const count = match[1]!.toLowerCase() === 'no' ? 0 : Number(match[1]!.replaceAll(',', ''));
    weeks[Math.floor((dateMs - firstSunday) / weekMs)]!.push({
      date, count, weekday: weekdayOf(date),
      ...(level && /^[0-4]$/.test(level) ? { level: Number(level) as ContributionLevel } : {}),
      ...(isHexColor(color) ? { color } : {}),
    });
    observed++;
  }
  if (observed === 0) throw new Error(`GitHub did not return a readable public calendar for @${login}.`);
  return normalizeWeeks(weeks, { source: 'github', username: login, from, to });
}

export async function loadLocalGitHubProfile(base: string, login: string, range: GitHubDateRange): Promise<ContributionCalendar> {
  if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login)) {
    throw new Error('Enter a GitHub username.');
  }

  const years = publicProfileYears(range);
  const today = recentGitHubRange().to;
  if (range.to > today) throw new Error('End date must be today or earlier.');
  const current = recentGitHubRange(today);
  const rolling = range.from === current.from && range.to === current.to;
  const segments = rolling ? [''] : years.map((year) => `/${year}`);
  const signal = AbortSignal.timeout(12000);
  const parts = await Promise.all(segments.map(async (segment) => {
    const response = await fetch(`${base}__jandikit-github/${login}${segment}`, { signal })
      .catch(() => { throw new Error(`Could not connect to GitHub for @${login}.`); });
    if (!response.ok) throw new Error(`Could not load the public calendar for @${login} (HTTP ${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const tooltips = new Map(Array.from(doc.querySelectorAll('tool-tip[for]'),
      (tip) => [tip.getAttribute('for'), tip.textContent ?? '']));
    return Array.from(doc.querySelectorAll('.ContributionCalendar-day[data-date]'), (cell) => ({
      date: cell.getAttribute('data-date')!,
      level: cell.getAttribute('data-level'),
      color: cell.getAttribute('fill'),
      label: tooltips.get(cell.id) || cell.getAttribute('aria-label') || cell.textContent || '',
    })).filter(({ date }) => !segment || date.startsWith(segment.slice(1) + '-'));
  }));
  return calendarFromPublicDays(login, parts.flat(), range);
}
