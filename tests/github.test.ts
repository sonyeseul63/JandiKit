import { describe, expect, it, vi } from 'vitest';
import { CalendarValidationError } from '../src/core';
import { collect, redact, toPublishedJson } from '../src/providers/collect';
import {
  CONTRIBUTIONS_QUERY,
  fetchGitHubCalendar,
  GitHubApiError,
  GITHUB_GRAPHQL_URL,
  parseContributionsResponse,
  resolveRange,
} from '../src/providers/github';
import { loadPublishedCalendar, parseCalendarJson } from '../src/providers/published';
import fixtureJson from './fixtures/github-response.json';

const fixture: unknown = fixtureJson;
const TOKEN = 'ghp_TESTTOKEN_should_never_leak_123';
const NOW = () => new Date('2026-12-02T10:00:00Z');

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn(async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    }),
  );
}

async function errorOf(p: Promise<unknown>): Promise<GitHubApiError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GitHubApiError);
    expect((e as Error).message).not.toContain(TOKEN);
    return e as GitHubApiError;
  }
  throw new Error('expected an error');
}

const call = (fetchImpl: typeof fetch, extra: Partial<Parameters<typeof fetchGitHubCalendar>[0]> = {}) =>
  fetchGitHubCalendar({ login: 'octocat', token: TOKEN, fetch: fetchImpl, now: NOW, ...extra });

describe('GitHub provider: successful response', () => {
  it('maps weeks by date and weekday, keeping partial weeks as null', async () => {
    const f = respond(200, fixture);
    const { calendar, totalContributions, sumOfDays } = await call(f);
    expect(calendar.source).toBe('github');
    expect(calendar.username).toBe('octocat');
    expect(calendar.weeks).toHaveLength(3);
    expect(calendar.weeks[0]!.slice(0, 3)).toEqual([null, null, null]); // before Wednesday
    expect(calendar.weeks[0]![3]!.date).toBe('2026-11-11');
    expect(calendar.weeks[2]!.slice(2)).toEqual([null, null, null, null, null]); // after Monday
    expect(calendar.from).toBe('2026-11-11');
    expect(calendar.to).toBe('2026-11-23');
    expect(totalContributions).toBe(sumOfDays);
  });

  it('sends the documented query with the token only in the Authorization header', async () => {
    const f = respond(200, fixture);
    await call(f, { from: '2026-01-01', to: '2026-06-30' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GITHUB_GRAPHQL_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe(`bearer ${TOKEN}`);
    const body = JSON.parse(init.body as string);
    expect(body.query).toBe(CONTRIBUTIONS_QUERY);
    expect(body.variables).toEqual({ login: 'octocat', from: '2026-01-01T00:00:00Z', to: '2026-06-30T23:59:59Z' });
    expect(init.body as string).not.toContain(TOKEN);
  });

  it('defaults to the last 365 days ending today (UTC)', () => {
    expect(resolveRange({ now: NOW })).toEqual({ from: '2025-12-03', to: '2026-12-02' });
  });
});

describe('T10 GitHub API errors are explicit, never zeros', () => {
  it('rejects a missing token before calling GitHub', async () => {
    const f = respond(200, fixture);
    expect((await errorOf(call(f, { token: '' }))).code).toBe('auth');
    expect(f).not.toHaveBeenCalled();
  });

  it('rejects invalid usernames and ranges before calling GitHub', async () => {
    const f = respond(200, fixture);
    for (const login of ['', '-bad', 'bad-', 'a'.repeat(40), 'no spaces', 'x/../y']) {
      expect((await errorOf(call(f, { login }))).code).toBe('input');
    }
    expect((await errorOf(call(f, { from: '2025-01-01', to: '2026-01-01' }))).code).toBe('input'); // 366 days
    expect((await errorOf(call(f, { from: '2026-05-01', to: '2026-04-01' }))).code).toBe('input');
    expect((await errorOf(call(f, { to: '2026-13-01' }))).code).toBe('input');
    expect(f).not.toHaveBeenCalled();
  });

  it('401 → auth', async () => {
    const e = await errorOf(call(respond(401, { message: 'Bad credentials' })));
    expect(e.code).toBe('auth');
    expect(e.status).toBe(401);
  });

  it('403 with remaining=0, 429, and RATE_LIMITED → rate-limit with reset time', async () => {
    const reset = String(Math.floor(Date.parse('2026-12-02T11:00:00Z') / 1000));
    const a = await errorOf(call(respond(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset })));
    expect(a.code).toBe('rate-limit');
    expect(a.resetAt).toBe('2026-12-02T11:00:00.000Z');
    expect(a.message).toContain('2026-12-02T11:00:00.000Z');
    expect((await errorOf(call(respond(429, {}, { 'retry-after': '60' })))).code).toBe('rate-limit');
    expect((await errorOf(call(respond(403, { message: 'You have exceeded a secondary rate limit' })))).code).toBe('rate-limit');
    const g = await errorOf(call(respond(200, { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] })));
    expect(g.code).toBe('rate-limit');
  });

  it('other 403 → forbidden; 5xx → http', async () => {
    expect((await errorOf(call(respond(403, { message: 'Resource not accessible by integration' })))).code).toBe('forbidden');
    const e = await errorOf(call(respond(502, 'Bad gateway')));
    expect(e.code).toBe('http');
    expect(e.status).toBe(502);
  });

  it('unknown user (null or NOT_FOUND) → not-found', async () => {
    expect((await errorOf(call(respond(200, { data: { user: null } })))).code).toBe('not-found');
    const nf = { data: { user: null }, errors: [{ type: 'NOT_FOUND', message: "Could not resolve to a User with the login of 'ghost'." }] };
    expect((await errorOf(call(respond(200, nf))))?.code).toBe('not-found');
  });

  it('other GraphQL errors → graphql, with GitHub’s messages', async () => {
    const e = await errorOf(call(respond(200, { errors: [{ type: 'INTERNAL', message: 'Something went wrong' }] })));
    expect(e.code).toBe('graphql');
    expect(e.message).toContain('Something went wrong');
  });

  it('network failure → network; non-JSON or wrong shape → invalid-response', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect((await errorOf(call(down as unknown as typeof fetch))).code).toBe('network');
    expect((await errorOf(call(respond(200, '<html>oops</html>')))).code).toBe('invalid-response');
    expect((await errorOf(call(respond(200, { data: { user: { contributionsCollection: {} } } })))).code).toBe('invalid-response');
    const badDay = { data: { user: { contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays: [{ date: 5 }] }] } } } } };
    expect((await errorOf(call(respond(200, badDay)))).code).toBe('invalid-response');
  });

  it('bad day data (negative count, weekday mismatch) → CalendarValidationError, not zeros', async () => {
    const clone = () => JSON.parse(JSON.stringify(fixture)) as typeof fixtureJson;
    const neg = clone();
    neg.data.user.contributionsCollection.contributionCalendar.weeks[1]!.contributionDays[2]!.contributionCount = -1;
    await expect(call(respond(200, neg))).rejects.toBeInstanceOf(CalendarValidationError);
    const wrongDay = clone();
    wrongDay.data.user.contributionsCollection.contributionCalendar.weeks[1]!.contributionDays[2]!.weekday = 5;
    await expect(call(respond(200, wrongDay))).rejects.toThrow(/does not match/);
  });

  it('no days at all → an "empty" error', async () => {
    const empty = { data: { user: { login: 'octocat', contributionsCollection: { contributionCalendar: { totalContributions: 0, weeks: [] } } } } };
    await expect(call(respond(200, empty))).rejects.toMatchObject({ code: 'empty' });
  });
});

describe('published JSON (what the browser reads)', () => {
  const calendar = parseContributionsResponse(fixture, 'octocat').calendar;
  const json = toPublishedJson(calendar, '2026-12-02T10:00:00.000Z');

  it('contains only the contract fields — never a token', () => {
    const parsed = JSON.parse(json);
    expect(Object.keys(parsed).sort()).toEqual(['from', 'generatedAt', 'schemaVersion', 'source', 'to', 'username', 'weeks']);
    expect(json).not.toMatch(/token|bearer|ghp_|authorization/i);
    expect(parseCalendarJson(parsed)).toEqual(parsed);
  });

  it('rejects unexpected fields and malformed shapes', () => {
    const parsed = JSON.parse(json);
    expect(() => parseCalendarJson({ ...parsed, token: 'x' })).toThrow(/Unexpected fields/);
    expect(() => parseCalendarJson([])).toThrow(CalendarValidationError);
    expect(() => parseCalendarJson({ ...parsed, weeks: 'nope' })).toThrow(/weeks/);
    expect(() => parseCalendarJson({ ...parsed, generatedAt: 'yesterday' })).toThrow(/generatedAt/);
    const badDay = JSON.parse(json);
    badDay.weeks[1][2] = { date: '2026-11-17', count: '3', weekday: 2 };
    expect(() => parseCalendarJson(badDay)).toThrow(CalendarValidationError);
  });

  it('loads published data, and returns null when nothing is published', async () => {
    const ok = vi.fn(async () => new Response(json, { headers: { 'content-type': 'application/json' } }));
    expect((await loadPublishedCalendar('data/contributions.json', ok))?.username).toBe('octocat');
    const missing = vi.fn(async () => new Response('', { status: 404 }));
    expect(await loadPublishedCalendar('x', missing)).toBeNull();
    // Vite's dev server answers unknown paths with index.html (200, text/html).
    const spa = vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
    expect(await loadPublishedCalendar('x', spa)).toBeNull();
    const broken = vi.fn(async () => new Response('{not json', { headers: { 'content-type': 'application/json' } }));
    await expect(loadPublishedCalendar('x', broken)).rejects.toThrow(/not valid JSON/);
    const server = vi.fn(async () => new Response('', { status: 500 }));
    await expect(loadPublishedCalendar('x', server)).rejects.toThrow(/HTTP 500/);
  });
});

describe('collect (data-collection script logic)', () => {
  const io = () => {
    const files = new Map<string, string>();
    const logs: string[] = [];
    return {
      files,
      logs,
      readText: async (p: string) => {
        if (!files.has(p)) throw new Error(`no file ${p}`);
        return files.get(p)!;
      },
      writeText: async (p: string, t: string) => void files.set(p, t),
      log: (m: string) => void logs.push(m),
      now: NOW,
    };
  };

  it('fetches with GITHUB_TOKEN and writes public JSON without the token', async () => {
    const x = io();
    const f = respond(200, fixture);
    await collect({ login: 'octocat', out: 'out.json' }, { GITHUB_TOKEN: TOKEN }, { ...x, fetch: f });
    const written = x.files.get('out.json')!;
    expect(written).not.toContain(TOKEN);
    expect(JSON.parse(written).generatedAt).toBe('2026-12-02T10:00:00.000Z');
    expect(x.logs.join('\n')).not.toContain(TOKEN);
    expect(x.logs[0]).toMatch(/Wrote 13 days \(2026-11-11\.\.2026-11-23\) for @octocat/);
  });

  it('uses GITHUB_REPOSITORY_OWNER when --login is not given (Actions)', async () => {
    const x = io();
    await collect({ out: 'o.json' }, { GITHUB_TOKEN: TOKEN, GITHUB_REPOSITORY_OWNER: 'octocat' }, { ...x, fetch: respond(200, fixture) });
    expect(x.files.has('o.json')).toBe(true);
  });

  it('converts a saved response offline, without a token or network', async () => {
    const x = io();
    x.files.set('saved.json', JSON.stringify(fixture));
    const f = respond(500, {});
    await collect({ login: 'octocat', out: 'o.json', response: 'saved.json' }, {}, { ...x, fetch: f });
    expect(f).not.toHaveBeenCalled();
    expect(JSON.parse(x.files.get('o.json')!).source).toBe('github');
  });

  it('writes nothing when the API fails', async () => {
    const x = io();
    await expect(collect({ login: 'octocat', out: 'o.json' }, { GITHUB_TOKEN: TOKEN }, { ...x, fetch: respond(401, {}) })).rejects.toMatchObject({ code: 'auth' });
    expect(x.files.size).toBe(0);
  });

  it('warns when GitHub’s total disagrees with the days', async () => {
    const x = io();
    const off = JSON.parse(JSON.stringify(fixture)) as typeof fixtureJson;
    off.data.user.contributionsCollection.contributionCalendar.totalContributions += 5;
    await collect({ login: 'octocat', out: 'o.json' }, { GITHUB_TOKEN: TOKEN }, { ...x, fetch: respond(200, off) });
    expect(x.logs.at(-1)).toMatch(/^Warning: GitHub reports/);
  });

  it('redact() removes a secret from any message', () => {
    expect(redact(`oops ${TOKEN} oops ${TOKEN}`, TOKEN)).toBe('oops [redacted] oops [redacted]');
    expect(redact('plain', undefined)).toBe('plain');
  });
});
