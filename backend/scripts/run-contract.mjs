#!/usr/bin/env node
/**
 * Runs the repository's own API contract suite (scripts/qa/api-contract.mjs) against this backend.
 * Starts a throwaway server on a free port with an empty temporary data directory, so no real store
 * data is touched (the contract suite resets the server it targets), then stops it.
 *
 *   npm run build && npm run contract
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.resolve(here, '..');
const repo = path.resolve(backend, '..');
const PASSWORD = 'Test-Shop-Pass-91'; // satisfies the password policy; matches api-contract.mjs's default

const port = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-contract-'));
const server = spawn(process.execPath, [path.join(here, 'dev-server.mjs')], {
  cwd: backend,
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(port),
    HOST: '127.0.0.1',
    IRIS_DATA_DIR: path.join(root, 'data'),
    IRIS_UPLOADS_DIR: path.join(root, 'uploads'),
    IRIS_ADMIN_PASSWORD: PASSWORD,
    IRIS_BCRYPT_COST: '4',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const stop = () => {
  server.kill();
  fs.rmSync(root, { recursive: true, force: true });
};
process.on('SIGINT', () => {
  stop();
  process.exit(130);
});

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start within 20s')), 20_000);
    server.stdout.on('data', (d) => /dev server on/.test(String(d)) && (clearTimeout(timer), resolve()));
    server.once('exit', (code) => reject(new Error(`server exited early (code ${code})`)));
  });
  const run = spawn(process.execPath, [path.join(repo, 'scripts', 'qa', 'api-contract.mjs'), `http://127.0.0.1:${port}`, 'owner', PASSWORD], { cwd: repo, stdio: 'inherit' });
  const code = await new Promise((resolve) => run.once('exit', resolve));
  stop();
  process.exit(code ?? 1);
} catch (e) {
  console.error(String(e));
  stop();
  process.exit(1);
}
