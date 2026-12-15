/**
 * Tests for the server shell scripts: infrastructure/docker/backup.sh and infrastructure/scripts/{deploy,rollback,restore,verify-backup}.sh.
 * They run the real scripts in a throw-away folder with stand-ins for `docker`, `pg_dump` and `pg_restore` (no Docker needed), and
 * check the failure paths that used to go unnoticed: a failed dump reported as a success, a failed `compose up` that skipped the
 * rollback, a rollback that re-ran the migrations. Run: pnpm test:ops   (needs a POSIX `sh`; skipped when there is none)
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const hasSh = spawnSync('sh', ['-c', 'true']).status === 0;
const work = mkdtempSync(join(process.env.E2E_TMP || tmpdir(), 'iris-ops-'));
after(() => rmSync(work, { recursive: true, force: true }));

/** Git Bash (msys) tools read `E:\x\y` as a host name; hand them `/e/x/y` instead. Identity on Linux. */
const posix = (p) => (process.platform === 'win32' ? p.replace(/^([A-Za-z]):/, (_m, d) => `/${d.toLowerCase()}`).replaceAll('\\', '/') : p);

const DOCKER_STUB = `#!/bin/sh
# stand-in for docker; behaviour is chosen by environment variables, every call is appended to $STUB_LOG
echo "docker $*" >> "$STUB_LOG"
case "$1" in
  compose)
    case "$*" in
      *" up "*)
        case "$*" in
          *--no-deps*) touch "$STUB_DIR/rolled-back"; [ "\${ROLLBACK_UP_FAILS:-0}" = 1 ] && exit 1; exit 0 ;;
        esac
        [ "\${UP_FAILS:-0}" = 1 ] && { echo "dependency failed to start: container iris-api-1 is unhealthy" >&2; exit 1; }
        exit 0 ;;
      *" build "*) [ "\${BUILD_FAILS:-0}" = 1 ] && exit 1; exit 0 ;;
      *"ps --status running postgres"*) echo "iris-postgres-1"; exit 0 ;;
      *"ps -q api web"*) echo c-api; echo c-web; exit 0 ;;
      *" exec "*"pg_dump"*)
        echo "PGDMP-partial"
        [ "\${DUMP_FAILS:-0}" = 1 ] && exit 1
        [ "\${DUMP_UNREADABLE:-0}" = 1 ] && exit 0
        echo "PGDMP-ok"; exit 0 ;;
      *" exec "*"pg_restore --list"*) grep -q "PGDMP-ok"; exit $? ;;
      *" logs "*) echo "log line"; exit 0 ;;
    esac
    exit 0 ;;
  image) [ "\${NO_IMAGES:-0}" = 1 ] && exit 1; exit 0 ;;
  inspect)
    if [ -f "$STUB_DIR/rolled-back" ]; then echo "\${HEALTH_ROLLED:-healthy}"; else echo "\${HEALTH:-healthy}"; fi
    exit 0 ;;
esac
exit 0
`;
// pg_dump / pg_restore as the backup container sees them (file arguments)
const PG_DUMP_STUB = `#!/bin/sh
while [ $# -gt 0 ]; do
  if [ "$1" = "--file" ]; then out="$2"; fi
  shift
done
echo "PGDMP-partial" > "$out"
[ "\${DUMP_FAILS:-0}" = 1 ] && exit 1
[ "\${DUMP_UNREADABLE:-0}" = 1 ] && exit 0
echo "PGDMP-ok" >> "$out"
`;
const PG_RESTORE_STUB = `#!/bin/sh
# pg_restore --list FILE
for last; do :; done
grep -q "PGDMP-ok" "$last"
`;

function sandbox() {
  const dir = mkdtempSync(join(work, 'box-'));
  const bin = join(dir, 'bin');
  const repoCopy = join(dir, 'repo');
  mkdirSync(bin);
  mkdirSync(join(repoCopy, 'infrastructure', 'docker'), { recursive: true });
  cpSync(join(repo, 'infrastructure', 'scripts'), join(repoCopy, 'infrastructure', 'scripts'), { recursive: true });
  cpSync(join(repo, 'infrastructure', 'docker', 'backup.sh'), join(repoCopy, 'infrastructure', 'docker', 'backup.sh'));
  writeFileSync(join(repoCopy, '.env'), 'POSTGRES_PASSWORD=x\n');
  mkdirSync(join(repoCopy, 'backups'));
  for (const [name, body] of [
    ['docker', DOCKER_STUB],
    ['pg_dump', PG_DUMP_STUB],
    ['pg_restore', PG_RESTORE_STUB],
  ]) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  const log = join(dir, 'calls.log');
  writeFileSync(log, '');
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const run = (script, args = [], env = {}, input) =>
    spawnSync('sh', [script, ...args], {
      cwd: repoCopy,
      input,
      encoding: 'utf8',
      env: {
        ...process.env,
        [pathKey]: `${bin}${delimiter}${process.env[pathKey] ?? ''}`,
        STUB_LOG: posix(log),
        STUB_DIR: posix(dir),
        HEALTH_POLL_SECONDS: '0',
        HEALTH_WAIT_TRIES: '2',
        ...env,
      },
    });
  return {
    dir,
    repo: repoCopy,
    backups: join(repoCopy, 'backups'),
    calls: () => readFileSync(log, 'utf8'),
    run,
    script: (name) => join('infrastructure', 'scripts', name),
  };
}

const out = (r) => `${r.stdout}${r.stderr}`;
const files = (dir) => readdirSync(dir).sort();

describe('backup.sh', { skip: !hasSh && 'no POSIX sh' }, () => {
  function backupBox(env = {}) {
    const box = sandbox();
    const dir = join(box.dir, 'backup-target');
    const uploads = join(box.dir, 'uploads');
    mkdirSync(dir);
    mkdirSync(join(uploads, '2026', '12'), { recursive: true });
    writeFileSync(join(uploads, '2026', '12', 'a.jpg'), 'image');
    const run = (extra = {}) =>
      box.run(join('infrastructure', 'docker', 'backup.sh'), ['--once'], {
        BACKUP_DIR: posix(dir),
        UPLOADS_DIR: posix(uploads),
        ...env,
        ...extra,
      });
    return { ...box, dir, uploads, backup: run };
  }

  it('makes a readable database dump and uploads archive and says so', () => {
    const box = backupBox();
    const r = box.backup();
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /backup \d{8}-\d{6} done/);
    const names = files(box.dir);
    assert.equal(names.filter((n) => /^iris-db-.*\.dump$/.test(n)).length, 1, names.join());
    assert.equal(names.filter((n) => /^iris-uploads-.*\.tar\.gz$/.test(n)).length, 1, names.join());
    assert.equal(names.filter((n) => n.includes('partial')).length, 0, 'no half-written file is left');
  });

  it('reports a failed pg_dump as a failure, keeps no partial dump and does not delete the old backups', () => {
    const box = backupBox({ DUMP_FAILS: '1' });
    const old = join(box.dir, 'iris-db-20260101-030000.dump');
    writeFileSync(old, 'PGDMP-ok');
    const longAgo = new Date(Date.now() - 40 * 86400_000);
    utimesSync(old, longAgo, longAgo);
    const r = box.backup();
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /backup FAILED: the database dump/);
    assert.doesNotMatch(r.stdout, /done/);
    assert.deepEqual(
      files(box.dir).filter((n) => n.endsWith('.dump')),
      ['iris-db-20260101-030000.dump'],
      'the good old backup is still there and no new bad one',
    );
    assert.equal(files(box.dir).filter((n) => n.includes('partial')).length, 0);
    // the uploads archive is independent of the database dump and is still made
    assert.equal(files(box.dir).filter((n) => /^iris-uploads-.*\.tar\.gz$/.test(n)).length, 1);
  });

  it('rejects a dump that pg_dump called finished but pg_restore cannot read', () => {
    const box = backupBox({ DUMP_UNREADABLE: '1' });
    const r = box.backup();
    assert.equal(r.status, 1, out(r));
    assert.equal(files(box.dir).filter((n) => n.endsWith('.dump')).length, 0);
  });

  it('removes backups older than BACKUP_KEEP_DAYS only after a successful run', () => {
    const box = backupBox({ BACKUP_KEEP_DAYS: '14' });
    const mk = (name, daysAgo) => {
      const p = join(box.dir, name);
      writeFileSync(p, 'x');
      const t = new Date(Date.now() - daysAgo * 86400_000);
      utimesSync(p, t, t);
    };
    mk('iris-db-20260101-030000.dump', 30);
    mk('iris-uploads-20260101-030000.tar.gz', 30);
    mk('iris-db-20261210-030000.dump', 3);
    const r = box.backup();
    assert.equal(r.status, 0, out(r));
    const names = files(box.dir);
    assert.ok(!names.includes('iris-db-20260101-030000.dump'), 'old dump pruned');
    assert.ok(!names.includes('iris-uploads-20260101-030000.tar.gz'), 'old archive pruned');
    assert.ok(names.includes('iris-db-20261210-030000.dump'), 'recent dump kept');
  });
});

describe('deploy.sh', { skip: !hasSh && 'no POSIX sh' }, () => {
  it('backs up, tags the previous images, builds, starts and reports success', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'));
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /deployed\./);
    assert.ok(
      files(box.backups).some((n) => /^pre-deploy-.*\.dump$/.test(n)),
      'pre-deploy dump kept',
    );
    assert.equal(files(box.backups).filter((n) => n.includes('partial')).length, 0);
    const calls = box.calls();
    assert.match(calls, /docker tag iris-api:latest iris-api:previous/);
    assert.ok(calls.indexOf('compose build') < calls.indexOf('compose up -d --remove-orphans'), 'build before up');
    assert.doesNotMatch(calls, /--no-deps/, 'no rollback');
  });

  it('rolls back when `compose up` fails (it used to stop right there and leave the store down)', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { UP_FAILS: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /rolling back to the previous images/);
    assert.match(r.stderr, /previous version is running again/);
    assert.match(box.calls(), /compose up -d --no-build --no-deps api web/, 'rollback ran without the migrate service');
  });

  it('rolls back when the new version never becomes healthy', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { HEALTH: 'unhealthy' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /NOT healthy/);
    assert.match(r.stderr, /previous version is running again/);
  });

  it('says so loudly when the rollback fails too', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { UP_FAILS: '1', ROLLBACK_UP_FAILS: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /THE ROLLBACK FAILED TOO/);
  });

  it('does not pretend to roll back on a first deployment (no previous images)', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { UP_FAILS: '1', NO_IMAGES: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /first deployment/);
    assert.doesNotMatch(box.calls(), /--no-deps/);
  });

  it('leaves the running store alone when the build fails', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { BUILD_FAILS: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /running store was not touched/);
    assert.doesNotMatch(box.calls(), /compose up/);
  });

  it('stops before building when the database backup fails', () => {
    const box = sandbox();
    const r = box.run(box.script('deploy.sh'), [], { DUMP_FAILS: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /nothing was changed/);
    assert.doesNotMatch(box.calls(), /compose build/);
    assert.equal(files(box.backups).length, 0, 'no partial or bad dump left behind');
  });

  it('keeps only the ten newest pre-deploy dumps', () => {
    const box = sandbox();
    for (let i = 1; i <= 12; i++) {
      const p = join(box.backups, `pre-deploy-202601${String(i).padStart(2, '0')}-000000.dump`);
      writeFileSync(p, 'PGDMP-ok');
      const t = new Date(Date.now() - (60 - i) * 86400_000);
      utimesSync(p, t, t);
    }
    const r = box.run(box.script('deploy.sh'));
    assert.equal(r.status, 0, out(r));
    const dumps = files(box.backups).filter((n) => n.startsWith('pre-deploy-'));
    assert.equal(dumps.length, 10, dumps.join());
    assert.ok(!dumps.includes('pre-deploy-20260101-000000.dump'), 'oldest removed');
  });

  it('works when started from another folder with a relative path', () => {
    const box = sandbox();
    const r = spawnSync('sh', [join('repo', 'infrastructure', 'scripts', 'deploy.sh')], {
      cwd: box.dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(box.dir, 'bin')}${delimiter}${process.env.PATH}`,
        STUB_LOG: posix(join(box.dir, 'calls.log')),
        STUB_DIR: posix(box.dir),
        HEALTH_POLL_SECONDS: '0',
      },
    });
    assert.equal(r.status, 0, out(r));
    assert.ok(existsSync(box.backups));
  });
});

describe('rollback.sh', { skip: !hasSh && 'no POSIX sh' }, () => {
  it('starts the previous images without running the migrations again, then makes them `latest`', () => {
    const box = sandbox();
    const r = box.run(box.script('rollback.sh'));
    assert.equal(r.status, 0, out(r));
    const calls = box.calls();
    assert.match(calls, /compose up -d --no-build --no-deps api web/);
    assert.match(calls, /docker tag iris-api:previous iris-api:latest/);
    assert.match(calls, /docker tag iris-web:previous iris-web:latest/);
  });

  it('refuses when there is no previous image', () => {
    const box = sandbox();
    const r = box.run(box.script('rollback.sh'), [], { NO_IMAGES: '1' });
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /no previous image/);
    assert.doesNotMatch(box.calls(), /compose up/);
  });

  it('fails when the previous images are not healthy either, and does not retag', () => {
    const box = sandbox();
    const r = box.run(box.script('rollback.sh'), [], { HEALTH_ROLLED: 'unhealthy' });
    assert.equal(r.status, 1, out(r));
    assert.doesNotMatch(box.calls(), /docker tag/);
  });
});

describe('restore.sh', { skip: !hasSh && 'no POSIX sh' }, () => {
  const good = (box) => {
    const p = join(box.backups, 'iris-db-20261211-030000.dump');
    writeFileSync(p, 'PGDMP-ok');
    return join('backups', 'iris-db-20261211-030000.dump');
  };

  it('replaces the database after the safety copy was made and checked', () => {
    const box = sandbox();
    const r = box.run(box.script('restore.sh'), [good(box)], {}, 'RESTORE\n');
    assert.equal(r.status, 0, out(r));
    assert.ok(
      files(box.backups).some((n) => /^before-restore-.*\.dump$/.test(n)),
      'safety copy kept',
    );
    assert.match(box.calls(), /DROP DATABASE iris -c ALTER DATABASE iris_restore RENAME TO iris/);
  });

  it('does nothing at all when the backup file cannot be read', () => {
    const box = sandbox();
    const p = join(box.backups, 'broken.dump');
    writeFileSync(p, 'garbage');
    const r = box.run(box.script('restore.sh'), [join('backups', 'broken.dump')], {}, 'RESTORE\n');
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /not a valid database backup/);
    assert.doesNotMatch(box.calls(), /compose stop|DROP DATABASE/);
  });

  it('does not replace the database when the safety copy fails, and starts the store again', () => {
    const box = sandbox();
    const r = box.run(box.script('restore.sh'), [good(box)], { DUMP_FAILS: '1' }, 'RESTORE\n');
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /safety copy .* failed; nothing was replaced/);
    const calls = box.calls();
    assert.doesNotMatch(calls, /DROP DATABASE/);
    assert.ok(calls.lastIndexOf('compose up -d') > calls.indexOf('compose stop web api caddy'), 'services started again');
  });

  it('asks first: any answer but RESTORE cancels', () => {
    const box = sandbox();
    const r = box.run(box.script('restore.sh'), [good(box)], {}, 'no\n');
    assert.equal(r.status, 1, out(r));
    assert.doesNotMatch(box.calls(), /compose stop|DROP DATABASE/);
  });
});

describe('verify-backup.sh', { skip: !hasSh && 'no POSIX sh' }, () => {
  const put = (box, name, body, hoursAgo = 1) => {
    const p = join(box.backups, name);
    writeFileSync(p, body);
    const t = new Date(Date.now() - hoursAgo * 3600_000);
    utimesSync(p, t, t);
  };
  const gz = (box, name, hoursAgo) => {
    // a real tar.gz made with the tools of the machine, in a folder of its own
    const src = join(box.dir, 'tar-src');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'a.jpg'), 'x');
    const r = spawnSync('tar', ['-czf', posix(join(box.backups, name)), '-C', posix(src), '.']);
    assert.equal(r.status, 0, String(r.stderr));
    const t = new Date(Date.now() - hoursAgo * 3600_000);
    utimesSync(join(box.backups, name), t, t);
  };

  it('passes when the newest database dump and uploads archive are fresh and readable', () => {
    const box = sandbox();
    put(box, 'iris-db-20261214-030000.dump', 'PGDMP-ok');
    gz(box, 'iris-uploads-20261214-030000.tar.gz', 1);
    const r = box.run(box.script('verify-backup.sh'));
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /OK {2}backups\/iris-db-/);
  });

  it('fails when there is no backup at all', () => {
    const box = sandbox();
    const r = box.run(box.script('verify-backup.sh'));
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /no database backup/);
    assert.match(r.stderr, /no uploads backup/);
  });

  it('fails when the newest backup is older than the limit', () => {
    const box = sandbox();
    put(box, 'iris-db-20261201-030000.dump', 'PGDMP-ok', 72);
    gz(box, 'iris-uploads-20261201-030000.tar.gz', 72);
    const r = box.run(box.script('verify-backup.sh'));
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /older than 26 hours/);
    assert.equal(box.run(box.script('verify-backup.sh'), ['100']).status, 0, 'a looser limit accepts it');
  });

  it('fails when the dump or the archive is damaged', () => {
    const box = sandbox();
    put(box, 'iris-db-20261214-030000.dump', 'PGDMP-partial');
    put(box, 'iris-uploads-20261214-030000.tar.gz', 'not a gzip file');
    const r = box.run(box.script('verify-backup.sh'));
    assert.equal(r.status, 1, out(r));
    assert.match(r.stderr, /cannot be read back/);
  });
});
