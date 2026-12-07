import type { ContributionCalendar } from '../core';
import { fetchGitHubCalendar, GitHubApiError, parseContributionsResponse, resolveRange } from './github';
import { parseCalendarJson } from './published';

/**
 * Data collection for GitHub Actions / local use, with all I/O injected so it
 * is testable without a network or file system. scripts/fetch-contributions.ts
 * wires it to Node.
 */
export interface CollectArgs {
  login?: string;
  from?: string;
  to?: string;
  out: string;
  /** Convert a saved GraphQL response file instead of calling the API. */
  response?: string;
}

export interface CollectIO {
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  log(message: string): void;
  fetch?: typeof fetch;
  now?: () => Date;
}

export const DEFAULT_OUT = 'public/data/contributions.json';

/** Only these fields are written; nothing else from the API or environment can leak into the file. */
export function toPublishedJson(calendar: ContributionCalendar, generatedAt: string): string {
  const published: ContributionCalendar = {
    schemaVersion: 1,
    source: calendar.source,
    ...(calendar.username ? { username: calendar.username } : {}),
    from: calendar.from,
    to: calendar.to,
    generatedAt,
    weeks: calendar.weeks.map((week) => week.map((d) => (d ? { date: d.date, count: d.count, weekday: d.weekday } : null))),
  };
  parseCalendarJson(JSON.parse(JSON.stringify(published))); // round-trip check with the browser's own parser
  return `${JSON.stringify(published)}\n`;
}

/** Removes a secret from any text before it is shown. */
export function redact(text: string, secret: string | undefined): string {
  return secret ? text.split(secret).join('[redacted]') : text;
}

export async function collect(
  args: CollectArgs,
  env: Readonly<Record<string, string | undefined>>,
  io: CollectIO,
): Promise<ContributionCalendar> {
  const login = args.login ?? env.GITHUB_REPOSITORY_OWNER;
  if (!login) throw new GitHubApiError('Pass --login <username> (or set GITHUB_REPOSITORY_OWNER).', 'input');

  let result;
  if (args.response) {
    const text = await io.readText(args.response);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new GitHubApiError(`${args.response} is not valid JSON.`, 'invalid-response');
    }
    result = parseContributionsResponse(body, login);
  } else {
    resolveRange({ from: args.from, to: args.to, now: io.now }); // fail fast on bad input
    result = await fetchGitHubCalendar({
      login,
      token: env.GITHUB_TOKEN ?? '',
      from: args.from,
      to: args.to,
      fetch: io.fetch,
      now: io.now,
    });
  }

  const { calendar, totalContributions, sumOfDays } = result;
  const generatedAt = (io.now?.() ?? new Date()).toISOString();
  await io.writeText(args.out, toPublishedJson(calendar, generatedAt));
  const days = calendar.weeks.flat().filter(Boolean).length;
  io.log(`Wrote ${days} days (${calendar.from}..${calendar.to}) for @${calendar.username ?? login}: ${sumOfDays} contributions → ${args.out}`);
  if (totalContributions !== sumOfDays) {
    io.log(`Warning: GitHub reports ${totalContributions} contributions in total, but the days add up to ${sumOfDays}.`);
  }
  return calendar;
}
