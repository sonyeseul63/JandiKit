/**
 * Collects GitHub contributions into a public JSON file for the viewer.
 *
 *   GITHUB_TOKEN=… npm run fetch:data -- --login <user> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out path]
 *   npm run fetch:data -- --login <user> --response saved-graphql-response.json
 *
 * The token is read from the environment only. It is never printed or written.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { collect, DEFAULT_OUT, redact } from '../src/providers/collect';

const HELP = `Usage: npm run fetch:data -- --login <user> [options]

Options:
  --login <user>     GitHub username (default: $GITHUB_REPOSITORY_OWNER)
  --from YYYY-MM-DD  first day (default: 364 days before --to)
  --to YYYY-MM-DD    last day (default: today, UTC)
  --out <path>       output file (default: ${DEFAULT_OUT})
  --response <file>  convert a saved GraphQL response instead of calling the API
  --help

Environment:
  GITHUB_TOKEN       token used for the GraphQL API (never printed or saved)
`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      login: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      out: { type: 'string', default: DEFAULT_OUT },
      response: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  const token = process.env.GITHUB_TOKEN;
  try {
    await collect(
      { login: values.login, from: values.from, to: values.to, out: values.out!, response: values.response },
      process.env,
      {
        readText: (path) => readFile(path, 'utf8'),
        writeText: async (path, text) => {
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, text, 'utf8');
        },
        log: (message) => console.log(redact(message, token)),
      },
    );
    return 0;
  } catch (e) {
    const err = e as Error & { code?: string };
    console.error(redact(`error${err.code ? ` [${err.code}]` : ''}: ${err.message}`, token));
    return 1;
  }
}

main().then((code) => process.exit(code));
