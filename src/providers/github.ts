import {
  addDays,
  isHexColor,
  type ContributionLevel,
  normalizeWeeks,
  parseDate,
  type ContributionCalendar,
  type RawContributionDay,
} from '../core';

/**
 * GitHub GraphQL provider (docs/05). Runs where a token can be kept secret —
 * GitHub Actions or a local shell — never in the browser bundle. The token is
 * only placed in the Authorization header; it never appears in errors, logs or
 * the returned calendar.
 */
export const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql';

export const CONTRIBUTIONS_QUERY = `query Contributions($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays { date weekday contributionCount color contributionLevel }
        }
      }
    }
  }
}`;

export type GitHubErrorCode =
  | 'input' // bad login / date range, caught before any request
  | 'auth' // missing, invalid or expired token
  | 'forbidden' // token lacks permission
  | 'rate-limit'
  | 'not-found' // no such user
  | 'graphql' // other GraphQL errors
  | 'http' // other non-2xx status
  | 'network' // request never completed
  | 'invalid-response'; // response did not match the expected shape

export class GitHubApiError extends Error {
  override name = 'GitHubApiError';
  readonly code: GitHubErrorCode;
  readonly status?: number;
  /** When a rate limit resets (ISO time), if GitHub said. */
  readonly resetAt?: string;

  constructor(message: string, code: GitHubErrorCode, extra: { status?: number; resetAt?: string } = {}) {
    super(message);
    this.code = code;
    this.status = extra.status;
    this.resetAt = extra.resetAt;
  }
}

const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
/** GitHub limits one contributionsCollection to at most one year. */
export const MAX_RANGE_DAYS = 365;

export interface GitHubFetchOptions {
  login: string;
  token: string;
  /** Inclusive YYYY-MM-DD. Default: `to` minus 364 days (365 days in total). */
  from?: string;
  /** Inclusive YYYY-MM-DD. Default: today (UTC). */
  to?: string;
  fetch?: typeof fetch;
  /** Injected clock for tests. */
  now?: () => Date;
}

export interface GitHubCalendarResult {
  calendar: ContributionCalendar;
  /** GitHub's own total for the range, for a consistency check. */
  totalContributions: number;
  /** Sum of the day counts we received. */
  sumOfDays: number;
}

export function resolveRange(options: Pick<GitHubFetchOptions, 'from' | 'to' | 'now'>): { from: string; to: string } {
  const check = (label: string, value: string) => {
    try {
      parseDate(value);
    } catch {
      throw new GitHubApiError(`${label} must be a YYYY-MM-DD date, got "${value}".`, 'input');
    }
  };
  const today = (options.now?.() ?? new Date()).toISOString().slice(0, 10);
  const to = options.to ?? today;
  check('to', to);
  const from = options.from ?? addDays(to, -(MAX_RANGE_DAYS - 1));
  check('from', from);
  if (from > to) throw new GitHubApiError(`from (${from}) is after to (${to}).`, 'input');
  const days = Math.round((parseDate(to) - parseDate(from)) / 86_400_000) + 1;
  if (days > MAX_RANGE_DAYS) {
    throw new GitHubApiError(`The range is ${days} days; GitHub allows at most ${MAX_RANGE_DAYS} per request.`, 'input');
  }
  return { from, to };
}

function rateLimitReset(headers: Headers): string | undefined {
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return new Date(reset * 1000).toISOString();
  const retryAfter = Number(headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return new Date(Date.now() + retryAfter * 1000).toISOString();
  return undefined;
}

function rateLimitError(headers: Headers, status?: number): GitHubApiError {
  const resetAt = rateLimitReset(headers);
  return new GitHubApiError(
    `GitHub's API rate limit was reached.${resetAt ? ` Try again after ${resetAt}.` : ' Try again later.'}`,
    'rate-limit',
    { status, resetAt },
  );
}

interface GraphQLError {
  type?: string;
  message?: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Fetches one year (or less) of a user's contribution calendar. */
export async function fetchGitHubCalendar(options: GitHubFetchOptions): Promise<GitHubCalendarResult> {
  const { login, token } = options;
  if (!LOGIN_RE.test(login)) throw new GitHubApiError(`"${login}" is not a valid GitHub username.`, 'input');
  if (!token) {
    throw new GitHubApiError('No GitHub token was provided. Set GITHUB_TOKEN.', 'auth');
  }
  const { from, to } = resolveRange(options);
  const doFetch = options.fetch ?? fetch;

  let response: Response;
  try {
    response = await doFetch(GITHUB_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'jandikit',
      },
      body: JSON.stringify({
        query: CONTRIBUTIONS_QUERY,
        variables: { login, from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` },
      }),
    });
  } catch (e) {
    throw new GitHubApiError(`Could not reach GitHub: ${(e as Error).message}`, 'network');
  }

  const text = await response.text().catch(() => '');
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  const message = isObject(body) && typeof body.message === 'string' ? body.message : '';

  if (!response.ok) {
    const status = response.status;
    if (status === 401) {
      throw new GitHubApiError('GitHub rejected the token (missing, invalid or expired).', 'auth', { status });
    }
    if (status === 429 || (status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(message)))) {
      throw rateLimitError(response.headers, status);
    }
    if (status === 403) {
      throw new GitHubApiError(`GitHub refused the request (403)${message ? `: ${message}` : ''}.`, 'forbidden', { status });
    }
    throw new GitHubApiError(`GitHub returned HTTP ${status}${message ? `: ${message}` : ''}.`, 'http', { status });
  }
  return parseContributionsResponse(body, login, response.headers);
}

/**
 * Turns a successful (HTTP 200) GraphQL body into a calendar. Exported so a
 * saved response can be converted offline (`--response` in the script).
 */
export function parseContributionsResponse(body: unknown, login: string, headers: Headers = new Headers()): GitHubCalendarResult {
  if (!isObject(body)) throw new GitHubApiError('GitHub returned a response that is not JSON.', 'invalid-response');

  const errors = Array.isArray(body.errors) ? (body.errors as GraphQLError[]) : [];
  if (errors.some((e) => e.type === 'RATE_LIMITED')) throw rateLimitError(headers);
  const data = isObject(body.data) ? body.data : null;
  const user = data && isObject(data.user) ? data.user : null;
  if (errors.some((e) => e.type === 'NOT_FOUND') || (data && data.user === null)) {
    throw new GitHubApiError(`GitHub user "${login}" was not found.`, 'not-found');
  }
  if (errors.length > 0) {
    const detail = errors.map((e) => e.message ?? e.type ?? 'unknown error').join('; ');
    throw new GitHubApiError(`GitHub GraphQL error: ${detail}`, 'graphql');
  }

  const collection = user && isObject(user.contributionsCollection) ? user.contributionsCollection : null;
  const calendarNode = collection && isObject(collection.contributionCalendar) ? collection.contributionCalendar : null;
  if (!calendarNode || !Array.isArray(calendarNode.weeks)) {
    throw new GitHubApiError('GitHub returned no contribution calendar.', 'invalid-response');
  }
  const weeks: RawContributionDay[][] = calendarNode.weeks.map((week: unknown, w: number) => {
    const days = isObject(week) ? week.contributionDays : undefined;
    if (!Array.isArray(days)) throw new GitHubApiError(`Week ${w} has no contributionDays.`, 'invalid-response');
    return days.map((day: unknown) => {
      if (!isObject(day) || typeof day.date !== 'string' || typeof day.contributionCount !== 'number') {
        throw new GitHubApiError(`Week ${w} has a malformed day.`, 'invalid-response');
      }
      const levels: Record<string, ContributionLevel> = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
      const level = typeof day.contributionLevel === 'string' && Object.prototype.hasOwnProperty.call(levels, day.contributionLevel)
        ? levels[day.contributionLevel] : undefined;
      return {
        date: day.date,
        ...(isHexColor(day.color) ? { color: day.color } : {}),
        ...(level !== undefined ? { level } : {}),
        count: day.contributionCount,
        ...(typeof day.weekday === 'number' ? { weekday: day.weekday } : {}),
      };
    });
  });

  const actualLogin = typeof user?.login === 'string' ? user.login : login;
  // Shape/date/count problems surface as CalendarValidationError ('invalid' or 'empty').
  const calendar = normalizeWeeks(weeks, { source: 'github', username: actualLogin });
  const sumOfDays = weeks.flat().reduce((s, d) => s + d.count, 0);
  const total = typeof calendarNode.totalContributions === 'number' ? calendarNode.totalContributions : sumOfDays;
  return { calendar, totalContributions: total, sumOfDays };
}
