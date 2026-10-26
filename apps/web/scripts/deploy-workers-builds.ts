import EmbeddedPostgres from 'embedded-postgres';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The deploy command of Cloudflare Workers Builds, which runs it on every push to main. It does
 * what the GitHub deploy job did: a throwaway PostgreSQL for db:setup and the build's page
 * collection, then deploy:vinext, which migrates production and publishes the Worker and its
 * container.
 *
 * Workers Builds hands its build secrets to the whole build, and db:setup prefers
 * DATABASE_URL_UNPOOLED over DATABASE_URL. The production URLs are therefore held back from
 * everything but the final step, so setup can never run against production.
 */

const productionKeys = ['DATABASE_URL_UNPOOLED', 'PROCESSOR_DATABASE_URL'] as const;
const required = [...productionKeys, 'SENTRY_AUTH_TOKEN'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) throw new Error(`Configure nas variáveis do build do Workers Builds: ${missing.join(', ')}.`);
const commit = process.env.WORKERS_CI_COMMIT_SHA;
if (!commit) throw new Error('WORKERS_CI_COMMIT_SHA ausente: este script roda no Workers Builds.');

const production = Object.fromEntries(productionKeys.map(key => [key, process.env[key]!]));
const outside = { ...process.env };
for (const key of productionKeys) delete outside[key];

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { cwd: process.cwd(), env, stdio: 'inherit', shell: process.platform === 'win32', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} terminou com código ${result.status}.`);
}

const listener = createServer();
await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = (listener.address() as { port: number }).port;
await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
const password = randomBytes(24).toString('hex');
const directory = mkdtempSync(join(tmpdir(), 'k5-build-pg-'));
const postgres = new EmbeddedPostgres({
  databaseDir: join(directory, 'data'), user: 'postgres', password, port, persistent: false,
  // PostgreSQL refuses to run as root, which is how a build container usually runs.
  createPostgresUser: process.getuid?.() === 0,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
});
await postgres.initialise();
await postgres.start();

// Build-time values only; runtime configuration comes from the Worker's vars and secrets.
const build: NodeJS.ProcessEnv = {
  ...outside,
  DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
  BETTER_AUTH_SECRET: 'ci-build-only-secret-not-used-at-runtime-000000',
  BETTER_AUTH_URL: 'http://localhost:3000',
  K5_CREDENTIALS_KEY: 'Y2ktYnVpbGQtb25seS1rZXktbm90LXVzZWQtYXQtcnQ=',
  K5_ENV_FILE: join(directory, 'no-env-file'),
  WRANGLER_SEND_METRICS: 'false',
  SENTRY_REQUIRE_SOURCEMAPS: 'true',
  SENTRY_RELEASE: commit,
  NEXT_PUBLIC_SENTRY_RELEASE: commit,
};

try {
  run('pnpm', ['db:setup'], build);
  run('pnpm', ['deploy:vinext'], { ...build, ...production });
} finally {
  await postgres.stop();
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
