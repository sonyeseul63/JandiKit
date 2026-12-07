import { CalendarValidationError, validateCalendar, type ContributionCalendar } from '../core';

/**
 * Reads the public contributions JSON that the data-collection script writes
 * (default: public/data/contributions.json → served at data/contributions.json).
 * No token is involved: the browser only ever sees this already-public file.
 */
export const PUBLISHED_DATA_PATH = 'data/contributions.json';

const ALLOWED_KEYS = new Set(['schemaVersion', 'source', 'username', 'from', 'to', 'generatedAt', 'weeks']);

/**
 * Validates untrusted JSON into a ContributionCalendar. Throws
 * CalendarValidationError ('invalid' / 'empty'). Unknown top-level keys are
 * rejected so nothing unexpected (e.g. a token) can ride along unnoticed.
 */
export function parseCalendarJson(value: unknown): ContributionCalendar {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new CalendarValidationError('Contribution data must be a JSON object.');
  }
  const obj = value as Record<string, unknown>;
  const extra = Object.keys(obj).filter((k) => !ALLOWED_KEYS.has(k));
  if (extra.length) throw new CalendarValidationError(`Unexpected fields in contribution data: ${extra.join(', ')}`);
  for (const key of ['from', 'to'] as const) {
    if (typeof obj[key] !== 'string') throw new CalendarValidationError(`"${key}" must be a date string.`);
  }
  if (obj.username !== undefined && typeof obj.username !== 'string') {
    throw new CalendarValidationError('"username" must be a string.');
  }
  if (obj.generatedAt !== undefined && (typeof obj.generatedAt !== 'string' || Number.isNaN(Date.parse(obj.generatedAt)))) {
    throw new CalendarValidationError('"generatedAt" must be an ISO date-time.');
  }
  if (!Array.isArray(obj.weeks)) throw new CalendarValidationError('"weeks" must be an array.');
  for (const week of obj.weeks) {
    if (!Array.isArray(week)) throw new CalendarValidationError('Each week must be an array.');
    for (const day of week) {
      if (day === null) continue;
      if (typeof day !== 'object' || typeof day.date !== 'string' || typeof day.count !== 'number' || typeof day.weekday !== 'number') {
        throw new CalendarValidationError('Each day must be null or { date, count, weekday }.');
      }
    }
  }
  const calendar = obj as unknown as ContributionCalendar;
  validateCalendar(calendar);
  return calendar;
}

/**
 * Loads published data. Returns null when nothing has been published yet
 * (404, or a dev server answering with its HTML fallback page), so the app
 * can fall back to clearly labelled sample data. Malformed data throws.
 */
export async function loadPublishedCalendar(
  url: string = PUBLISHED_DATA_PATH,
  doFetch: typeof fetch = fetch,
): Promise<ContributionCalendar | null> {
  let response: Response;
  try {
    response = await doFetch(url, { cache: 'no-cache' });
  } catch {
    return null; // offline / blocked: behave as if nothing is published
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new CalendarValidationError(`Could not load contribution data (HTTP ${response.status}).`);
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('json')) return null;
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new CalendarValidationError('The contribution data file is not valid JSON.');
  }
  return parseCalendarJson(json);
}
