import { isHexColor } from './color';
import type { ContributionLevel } from './contributionPolicy';
import { DAYS_PER_WEEK, type ContributionCalendar, type ContributionDay } from './types';
import { addDays, parseDate, weekdayOf } from './date';

/**
 * - `empty`: structurally fine but there is nothing to draw (show guidance, not a crash).
 * - `invalid`: the data breaks the contract (show an error; never render it as zeros).
 */
export type CalendarErrorCode = 'empty' | 'invalid';

export class CalendarValidationError extends Error {
  override name = 'CalendarValidationError';
  readonly code: CalendarErrorCode;

  constructor(message: string, code: CalendarErrorCode = 'invalid') {
    super(message);
    this.code = code;
  }
}

function fail(message: string): never {
  throw new CalendarValidationError(message, 'invalid');
}

function checkDate(date: string, label: string): void {
  try {
    parseDate(date);
  } catch (e) {
    fail(`${label}: ${(e as Error).message}`);
  }
}

/**
 * Validates the calendar contract (docs/05). Throws CalendarValidationError.
 *
 * The grid is anchored on the Sunday of week 0; every observed day must sit at
 * exactly `anchor + week*7 + weekday`. That single rule rejects out-of-order
 * weeks, duplicate dates, wrong weekday slots and gaps between weeks, while
 * still allowing null (missing) slots anywhere — typically the partial first
 * and last weeks.
 */
export function validateCalendar(calendar: ContributionCalendar): void {
  if (calendar.schemaVersion !== 1) fail(`Unsupported schemaVersion: ${String(calendar.schemaVersion)}`);
  if (calendar.source !== 'mock' && calendar.source !== 'github') fail(`Unknown source: ${String(calendar.source)}`);
  checkDate(calendar.from, 'from');
  checkDate(calendar.to, 'to');
  if (calendar.from > calendar.to) fail(`from (${calendar.from}) is after to (${calendar.to})`);
  if (!Array.isArray(calendar.weeks) || calendar.weeks.length === 0) {
    throw new CalendarValidationError('The calendar has no weeks.', 'empty');
  }

  let anchor: string | null = null;
  let observed = 0;
  calendar.weeks.forEach((week, w) => {
    if (!Array.isArray(week) || week.length !== DAYS_PER_WEEK) {
      fail(`Week ${w} has ${Array.isArray(week) ? week.length : 'no'} slots, expected ${DAYS_PER_WEEK}`);
    }
    week.forEach((day, slot) => {
      if (day === null) return;
      if (typeof day !== 'object') fail(`Week ${w} slot ${slot} is not a day or null`);
      checkDate(day.date, `Week ${w} slot ${slot}`);
      if (day.weekday !== slot) fail(`${day.date}: weekday ${day.weekday} stored in slot ${slot}`);
      if (weekdayOf(day.date) !== slot) fail(`${day.date}: is not weekday ${slot}`);
      if (typeof day.count !== 'number' || !Number.isInteger(day.count) || day.count < 0) {
        fail(`${day.date}: count must be an integer >= 0, got ${String(day.count)}`);
      }
      if (day.color !== undefined && !isHexColor(day.color)) fail(`${day.date}: invalid contribution color`);
      if (day.level !== undefined && (!Number.isInteger(day.level) || day.level < 0 || day.level > 4)) {
        fail(`${day.date}: invalid contribution level`);
      }
      if (day.date < calendar.from || day.date > calendar.to) {
        fail(`${day.date}: outside the calendar range ${calendar.from}..${calendar.to}`);
      }
      const offset = w * DAYS_PER_WEEK + slot;
      anchor ??= addDays(day.date, -offset);
      const expected = addDays(anchor, offset);
      if (day.date !== expected) {
        fail(`${day.date}: expected ${expected} at week ${w} slot ${slot} (weeks must be consecutive and unique)`);
      }
      observed++;
    });
  });
  if (observed === 0) {
    throw new CalendarValidationError('The calendar has no observed days.', 'empty');
  }
}

/** A day as delivered by a source, before it is placed in a 7-slot week. */
export interface RawContributionDay {
  date: string;
  count: number;
  /** Optional; if given it must agree with the date. */
  weekday?: number;
  color?: string;
  level?: ContributionLevel;
}

export interface CalendarMeta {
  source: ContributionCalendar['source'];
  username?: string;
  from?: string;
  to?: string;
}

/**
 * Turns source weeks (which may hold fewer than 7 days, e.g. GitHub's partial
 * first/last week) into the fixed 7-slot contract. Week order and length come
 * from the input — there is no fixed 52-week assumption. Missing days become null.
 */
export function normalizeWeeks(rawWeeks: ReadonlyArray<ReadonlyArray<RawContributionDay>>, meta: CalendarMeta): ContributionCalendar {
  const weeks: Array<Array<ContributionDay | null>> = rawWeeks.map((rawWeek, w) => {
    const slots: Array<ContributionDay | null> = new Array<ContributionDay | null>(DAYS_PER_WEEK).fill(null);
    for (const raw of rawWeek) {
      checkDate(raw.date, `Week ${w}`);
      const weekday = weekdayOf(raw.date);
      if (raw.weekday !== undefined && raw.weekday !== weekday) {
        fail(`${raw.date}: source weekday ${raw.weekday} does not match the date (weekday ${weekday})`);
      }
      if (slots[weekday]) fail(`Week ${w} has two days for weekday ${weekday}`);
      slots[weekday] = { date: raw.date, count: raw.count, weekday, ...(raw.color !== undefined ? { color: raw.color } : {}), ...(raw.level !== undefined ? { level: raw.level } : {}) };
    }
    return slots;
  });

  const dates = weeks.flat().filter((d): d is ContributionDay => d !== null).map((d) => d.date);
  const calendar: ContributionCalendar = {
    schemaVersion: 1,
    source: meta.source,
    ...(meta.username ? { username: meta.username } : {}),
    from: meta.from ?? dates[0] ?? '',
    to: meta.to ?? dates.at(-1) ?? '',
    weeks,
  };
  if (dates.length === 0) {
    throw new CalendarValidationError('The source returned no contribution days.', 'empty');
  }
  validateCalendar(calendar);
  return calendar;
}

/** Groups a chronological list of consecutive days into Sunday-started weeks. */
export function groupIntoWeeks(days: ReadonlyArray<RawContributionDay>): RawContributionDay[][] {
  const weeks: RawContributionDay[][] = [];
  for (const day of days) {
    if (weeks.length === 0 || weekdayOf(day.date) === 0) weeks.push([]);
    weeks[weeks.length - 1]!.push(day);
  }
  return weeks;
}

export interface CalendarStats {
  weeks: number;
  observedDays: number;
  /** Grid cells with no data (e.g. before `from` in the first week). */
  missingDays: number;
  activeDays: number;
  total: number;
  maxCount: number;
}

export function calendarStats(calendar: ContributionCalendar): CalendarStats {
  let observedDays = 0;
  let activeDays = 0;
  let total = 0;
  let maxCount = 0;
  for (const week of calendar.weeks) {
    for (const day of week) {
      if (!day) continue;
      observedDays++;
      if (day.count > 0) activeDays++;
      total += day.count;
      if (day.count > maxCount) maxCount = day.count;
    }
  }
  return {
    weeks: calendar.weeks.length,
    observedDays,
    missingDays: calendar.weeks.length * DAYS_PER_WEEK - observedDays,
    activeDays,
    total,
    maxCount,
  };
}
