#!/usr/bin/env node
/**
 * يشغّل حزمة AWS (release/aws) محلياً بـ Docker Compose كما تعمل على الخادم — Caddy بشهادة من جهة إصدار محلية
 * أمام Apache + PHP — ثم كل فحوص HTTP والمتصفح عليها، ويزيلها في النهاية. نفس الخطوات في CI (.github/workflows/ci.yml).
 *
 *   npm run package:aws && node scripts/qa/aws-stack.mjs [--keep]
 *
 * المنافذ (127.0.0.1): 18443 HTTPS عبر Caddy · 18080 HTTP (تحويل) · 18081 Apache مباشرة لفحوص المتصفح
 * (Chrome لا يثق بجهة الإصدار المحلية؛ TLS نفسه يفحصه security-scan عبر NODE_EXTRA_CA_CERTS).
 * كلمة مرور المالك عشوائية لكل تشغيل، في ملف سري مؤقت لا يُطبع.
 * لا يمس أي بيانات حقيقية: مشروع compose منفصل (iris-qa) بمجلدات Docker تُحذف عند الانتهاء.
 * CHROME_PATH لمسار Chrome على لينكس.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bundle = path.join(root, 'release', 'aws');
const keep = process.argv.includes('--keep');
if (!fs.existsSync(path.join(bundle, 'compose.yaml'))) {
  console.error('✗ لا توجد حزمة في release/aws. شغّل: npm run package:aws');
  process.exit(2);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-qa-'));
const secrets = path.join(work, 'secrets');
fs.mkdirSync(secrets);
let password;
do password = `Qa-${randomBytes(15).toString('base64url')}`;
while (/owner/i.test(password));
fs.writeFileSync(path.join(secrets, 'admin_password'), password, { mode: 0o644 });

const envFile = path.join(work, 'iris.env');
const writeEnv = (siteUrl) =>
  fs.writeFileSync(
    envFile,
    [`IRIS_DOMAIN=localhost`, `IRIS_SITE_URL=${siteUrl}`, `IRIS_ADMIN_USER=owner`, `IRIS_SECRETS=${secrets}`, `IRIS_RELEASE=qa`, ''].join(
      '\n',
    ),
  );
writeEnv('https://localhost');

// منافذ محلية ومجلدات Docker مسماة بدل /srv/iris (يُحذف كل شيء عند الانتهاء)
const override = path.join(work, 'compose.qa.yaml');
fs.writeFileSync(
  override,
  `services:
  app:
    ports: ['127.0.0.1:18081:8080']
    volumes: !override
      - qa-data:/var/www/html/api/data
      - qa-uploads:/var/www/html/uploads
  caddy:
    ports: !override
      - '127.0.0.1:18080:80'
      - '127.0.0.1:18443:443'
    volumes: !override
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - qa-caddy-data:/data
      - qa-caddy-config:/config
volumes:
  qa-data: {}
  qa-uploads: {}
  qa-caddy-data: {}
  qa-caddy-config: {}
`,
);

const compose = (...args) =>
  execFileSync(
    'docker',
    [
      'compose',
      '--project-name',
      'iris-qa',
      '--project-directory',
      bundle,
      '--env-file',
      envFile,
      '-f',
      path.join(bundle, 'compose.yaml'),
      '-f',
      override,
      ...args,
    ],
    {
      stdio: 'inherit',
    },
  );
const app = (script) => compose('exec', '-T', 'app', 'sh', '-c', script);

/** بيانات المتجر من الصفر بين الفحوص (حدود المحاولات، كلمة المرور المحفوظة، الطلبات، الصور) */
function resetStore() {
  app('rm -rf /var/www/html/api/data/* /var/www/html/api/data/.lock /var/www/html/uploads/20* /var/www/html/uploads/fonts');
  compose('restart', 'app');
  compose('up', '-d', '--wait', '--wait-timeout', '120', 'app');
}

const results = [];
const caFile = path.join(work, 'caddy-root.crt');
function suite(name, script, args, { https = false } = {}) {
  console.log(`\n━━━━━━━━ ${name}`);
  const env = { ...process.env, ...(https ? { NODE_EXTRA_CA_CERTS: caFile } : {}) };
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/qa', script), ...args], { stdio: 'inherit', env, cwd: root });
  results.push([name, r.status === 0]);
}

let failed = false;
try {
  compose('up', '-d', '--build', '--wait', '--wait-timeout', '240');
  compose('cp', 'caddy:/data/caddy/pki/authorities/local/root.crt', caFile);

  console.log('\n━━━━━━━━ PHP syntax (every file in the image)');
  try {
    app('for f in $(find /var/www/html/api -name "*.php"); do php -l "$f" >/dev/null || exit 1; done; echo "php -l: all files OK"');
    results.push(['PHP syntax', true]);
  } catch {
    results.push(['PHP syntax', false]);
  }

  const https = 'https://localhost:18443';
  const http = 'http://localhost:18081';
  suite('API contract over HTTPS (PHP)', 'api-contract.mjs', [https, 'owner', password], { https: true });
  resetStore();
  suite(
    'Security scan (passive + active)',
    'security-scan.mjs',
    [https, '--http-port', '18080', '--local-ca', '--owner', `owner:${password}`],
    { https: true },
  );
  resetStore();
  suite('Customer purchase flow', 'flow-purchase.mjs', [http]);
  suite('Owner flow', 'flow-owner-store.mjs', [http, password]);
  resetStore();
  suite('Route sweep (public + admin)', 'sweep-routes.mjs', [http, password]);
  suite('SEO (production domain)', 'seo-check.mjs', [http, 'https://localhost']);
  suite('Photo-scanner vendor files', 'vendor-scan-check.mjs', [http]);

  // نسخة التجربة (Stage=staging): بلا site_url لا يُفهرس شيء
  writeEnv('');
  compose('up', '-d', '--wait', '--wait-timeout', '120', 'app');
  suite('SEO (staging: never indexable)', 'seo-check.mjs', [http]);
} catch (e) {
  console.error(`✗ ${e.message}`);
  failed = true;
  try {
    compose('logs', '--tail', '80');
  } catch {
    // السجلات للتشخيص فقط
  }
} finally {
  if (!keep) {
    try {
      compose('down', '-v', '--rmi', 'local');
    } catch {
      console.error('! تعذر إزالة الحاويات: docker compose --project-name iris-qa down -v');
    }
    fs.rmSync(work, { recursive: true, force: true });
  } else console.log(`\n--keep: الحاويات تعمل (iris-qa)، والملفات في ${work}`);
}

console.log('\n━━━━━━━━ النتيجة');
for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
if (failed || results.some(([, ok]) => !ok)) process.exit(1);
