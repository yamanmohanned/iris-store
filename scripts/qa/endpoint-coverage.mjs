#!/usr/bin/env node
/**
 * Proves every endpoint of the API is exercised by the integration tests (and answers 2xx at least once).
 *   node scripts/qa/endpoint-coverage.mjs                  runs the API tests with request logging, then compares with docs/openapi.json
 *   node scripts/qa/endpoint-coverage.mjs <routes.jsonl>   compares an existing log (IRIS_ROUTE_LOG=<file> pnpm --filter @iris/api test)
 * Exit code 1 when an endpoint was never called, or never succeeded.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
let logFile = process.argv[2];
if (!logFile) {
  logFile = join(mkdtempSync(join(process.env.E2E_TMP || tmpdir(), 'iris-routes-')), 'routes.jsonl');
  const run = spawnSync('pnpm', ['--filter', '@iris/api', 'run', 'test'], {
    cwd: root,
    env: { ...process.env, IRIS_ROUTE_LOG: logFile },
    stdio: 'inherit',
    shell: true,
  });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
const spec = JSON.parse(readFileSync(join(root, 'docs', 'openapi.json'), 'utf8'));
const calls = readFileSync(logFile, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((c) => !c.unknownRoute);

const operations = [];
for (const [path, item] of Object.entries(spec.paths)) {
  for (const method of Object.keys(item)) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
    const regex = new RegExp(`^${path.replace(/^\/api\/v1/, '').replace(/\{[^}]+\}/g, '[^/]+')}$`);
    operations.push({ method: method.toUpperCase(), path, regex });
  }
}

let missing = 0;
for (const op of operations) {
  const hits = calls.filter((c) => c.method === op.method && op.regex.test(c.path));
  const ok = hits.filter((c) => c.status >= 200 && c.status < 300).length;
  const mark = ok ? 'OK ' : hits.length ? 'REJ' : 'NO ';
  if (!ok) missing += 1;
  console.log(`${mark}  ${op.method.padEnd(6)} ${op.path.padEnd(42)} ${hits.length} calls, ${ok} succeeded`);
}
console.log(`\n${operations.length - missing}/${operations.length} endpoints exercised with at least one successful call`);
process.exit(missing ? 1 : 0);
