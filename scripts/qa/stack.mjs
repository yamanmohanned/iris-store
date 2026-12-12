/**
 * Starts a throw-away copy of the whole production build for tests: its own PostgreSQL (embedded, temp directory),
 * migrations + starter data, the built NestJS API, the built Next.js app and a tiny SMTP sink that records
 * order-notification emails. Nothing here touches a developer database or a real mail server.
 *
 *   import { startStack } from './stack.mjs';  const stack = await startStack();  …  await stack.stop();
 *
 * Needs `pnpm build` first. Ports/paths can be overridden with E2E_* variables.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const freePort = () =>
  new Promise((ok, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });

/** Readable text of a raw message: decodes base64 / quoted-printable bodies and RFC 2047 subjects. */
function decodeMail(raw) {
  const [head, ...rest] = raw.split('\n\n');
  const body = rest.join('\n\n');
  const unfolded = head.replace(/\n[ \t]+/g, ' ');
  const subject = (unfolded.match(/^Subject:\s*(.*)$/im)?.[1] ?? '').replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, kind, text) =>
    kind.toLowerCase() === 'b'
      ? Buffer.from(text, 'base64').toString('utf8')
      : Buffer.from(
          text.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))),
          'latin1',
        ).toString('utf8'),
  );
  const encoding = unfolded.match(/^Content-Transfer-Encoding:\s*(\S+)/im)?.[1]?.toLowerCase();
  let text = body;
  if (encoding === 'base64') text = Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
  else if (encoding === 'quoted-printable')
    text = Buffer.from(
      body.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))),
      'latin1',
    ).toString('utf8');
  return `${head}\n\nSubject (decoded): ${subject}\n\n${text}`;
}

/** Minimal SMTP receiver: accepts any message and keeps the raw DATA for assertions. */
function startSmtpSink(port) {
  const messages = [];
  const server = createServer((socket) => {
    let inData = false;
    let data = '';
    let buffer = '';
    const send = (line) => socket.write(`${line}\r\n`);
    send('220 sink ready');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push(decodeMail(data));
            data = '';
            send('250 queued');
          } else data += `${line}\n`;
          continue;
        }
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === 'EHLO' || verb === 'HELO') send('250 sink');
        else if (verb === 'DATA') {
          inData = true;
          send('354 go ahead');
        } else if (verb === 'QUIT') {
          send('221 bye');
          socket.end();
        } else send('250 ok');
      }
    });
    socket.on('error', () => {});
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ messages, close: () => server.close() })));
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

export async function startStack({ log = false, siteUrl = false, env: extraEnv = {} } = {}) {
  const work = mkdtempSync(join(process.env.E2E_TMP || tmpdir(), 'iris-stack-'));
  const [pgPort, apiPort, webPort, smtpPort] = await Promise.all([freePort(), freePort(), freePort(), freePort()]);
  const setupCode = `E2E-${randomBytes(4).toString('hex').toUpperCase()}`;
  const database = `postgresql://iris:iris-local-only@127.0.0.1:${pgPort}/iris`;

  const { startPostgres } = await import('../dev-postgres.mjs');
  const pg = await startPostgres({ dir: join(work, 'pg'), port: pgPort, persistent: false });

  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const env = {
    ...process.env,
    [pathKey]: `${join(root, 'node_modules', '.bin')}${delimiter}${process.env[pathKey] ?? ''}`,
    NODE_ENV: 'production',
    DATABASE_URL: database,
    APP_SECRET: randomBytes(32).toString('hex'),
    API_PORT: String(apiPort),
    API_HOST: '127.0.0.1',
    API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
    SITE_URL: siteUrl ? `http://127.0.0.1:${webPort}` : '',
    ALLOWED_ORIGINS: `http://127.0.0.1:${webPort},http://localhost:${webPort}`,
    UPLOAD_DIR: join(work, 'uploads'),
    OWNER_SETUP_CODE: setupCode,
    ...extraEnv,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtpPort),
    SMTP_SECURE: 'false',
    NOTIFY_EMAIL: 'owner@example.test',
    MAIL_FROM: 'IRIS Test <no-reply@example.test>',
    LOG_LEVEL: 'warn',
    THROTTLE_LIMIT: '100000',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  mkdirSync(env.UPLOAD_DIR, { recursive: true });
  const sink = await startSmtpSink(smtpPort);

  const prisma = join(root, 'node_modules', 'prisma', 'build', 'index.js');
  for (const args of [
    ['migrate', 'deploy'],
    ['db', 'seed'],
  ]) {
    const r = spawnSync(process.execPath, [prisma, ...args], { cwd: root, env, stdio: log ? 'inherit' : 'pipe' });
    if (r.status !== 0) {
      await pg.stop();
      throw new Error(`prisma ${args.join(' ')} failed: ${r.stderr?.toString().slice(-600) ?? ''}`);
    }
  }

  const stdio = log ? 'inherit' : 'ignore';
  const api = spawn(process.execPath, ['--enable-source-maps', 'dist/main.js'], { cwd: join(root, 'apps', 'api'), env, stdio });
  const webDir = join(root, 'apps', 'web');
  const web = spawn(
    process.execPath,
    [join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '--port', String(webPort), '--hostname', '127.0.0.1'],
    {
      cwd: webDir,
      env,
      stdio,
    },
  );

  const baseUrl = `http://127.0.0.1:${webPort}`;
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const deadline = Date.now() + 90_000;
  for (const url of [`${apiUrl}/api/v1/health/ready`, baseUrl]) {
    while (
      !(await fetch(url).then(
        (r) => r.ok,
        () => false,
      ))
    ) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${url}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  let stopped = false;
  return {
    baseUrl,
    apiUrl,
    setupCode,
    database,
    emails: sink.messages,
    async stop() {
      if (stopped) return;
      stopped = true;
      killTree(web);
      killTree(api);
      sink.close();
      await pg.stop().catch(() => {});
      try {
        rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        /* temp dir cleanup is best effort */
      }
    },
  };
}
