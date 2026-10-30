#!/usr/bin/env node
/**
 * يجهّز حزمة النشر على AWS: release/aws/ (+ release/iris-store-aws.tar.gz)
 *
 *   npm run package:aws        ← يبني حزمة الاستضافة (npm run package) ثم يضيف إليها ملفات الحاويات
 *
 * المحتوى (يُرفع الملف المضغوط إلى s3://<bucket>/releases/ وينشره iris-deploy على الخادم — docs/AWS-DEPLOYMENT.md):
 *   Dockerfile, compose.yaml, compose.aws.yaml, Caddyfile, apache-iris.conf, php-iris.ini, config.php, entrypoint.sh
 *   host/deploy.sh, host/backup.sh       يشغّلهما الخادم
 *   site/                                 release/hosting كما هي، مع config.php الذي يقرأ متغيرات البيئة (بلا أي سر)
 *   VERSION                               رقم الإصدار من git
 *
 * لا يقرأ كلمة مرور ولا نطاقاً من البيئة: النطاق وكلمة المرور الأولى في قالب CloudFormation وSSM، لا في الحزمة.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hosting = path.join(root, 'release', 'hosting');
const source = path.join(root, 'deploy', 'aws');
const out = path.join(root, 'release', 'aws');

if (!fs.existsSync(path.join(hosting, 'index.html'))) {
  console.error('✗ لا توجد حزمة في release/hosting. شغّل: npm run package:aws');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// 1) ملفات الحاويات والخادم (CloudFormation يُرفع من المستودع مباشرة، لا من الحزمة)
for (const name of fs.readdirSync(source)) {
  if (name === 'cloudformation.yaml') continue;
  fs.cpSync(path.join(source, name), path.join(out, name), { recursive: true });
}

// 2) الموقع كما يُرفع للاستضافة، مع config.php الخاص بـ AWS (أي كلمة مرور كتبها package.mjs لا تخرج في هذه الحزمة)
fs.cpSync(hosting, path.join(out, 'site'), { recursive: true });
fs.copyFileSync(path.join(source, 'config.php'), path.join(out, 'site', 'api', 'config.php'));
const leftover = fs.readFileSync(path.join(out, 'site', 'api', 'config.php'), 'utf8');
if (/'admin_password'\s*=>\s*'(?!CHANGE-ME')/.test(leftover)) {
  console.error('✗ config.php في الحزمة يحتوي كلمة مرور مكتوبة');
  process.exit(1);
}

// 3) رقم الإصدار: الالتزام الحالي (+dirty إن وُجدت تعديلات غير ملتزمة)
let version = 'dev';
try {
  const sha = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root }).toString().trim();
  const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root }).toString().trim() !== '';
  version = `${sha}${dirty ? '-dirty' : ''}`;
} catch {
  // ليس مستودع git: يبقى dev
}
fs.writeFileSync(path.join(out, 'VERSION'), `${version}\n${new Date().toISOString()}\n`);

// 4) أسطر LF (الحاوية والخادم لينكس؛ CRLF في entrypoint.sh يمنع تشغيله)
const TEXT =
  /(^|\.)(sh|ya?ml|conf|ini|php|html|json|txt|xml|webmanifest|htaccess|js|mjs|css|svg|map)$|^(Dockerfile|Caddyfile|VERSION|\.htaccess)$/i;
(function lf(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) lf(p);
    else if (TEXT.test(e.name)) {
      const src = fs.readFileSync(p);
      if (src.includes(13)) fs.writeFileSync(p, src.toString('utf8').replace(/\r\n?/g, '\n'));
    }
  }
})(out);
for (const sh of ['entrypoint.sh', 'host/deploy.sh', 'host/backup.sh', 'host/healthcheck.sh']) fs.chmodSync(path.join(out, sh), 0o755);

// 5) ملف مضغوط واحد (tar.gz) + بصمته
const tgz = path.join(root, 'release', 'iris-store-aws.tar.gz');
fs.rmSync(tgz, { force: true });
// ويندوز: tar المدمج (bsdtar) لا tar الخاص بـ Git Bash
const winTar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
const tar = process.platform === 'win32' && fs.existsSync(winTar) ? winTar : 'tar';
execFileSync(tar, ['-c', '-z', '-f', tgz, '-C', out, '.'], { stdio: 'inherit' });
const sha256 = createHash('sha256').update(fs.readFileSync(tgz)).digest('hex');
fs.writeFileSync(`${tgz}.sha256`, `${sha256}  iris-store-aws.tar.gz\n`);

console.log(`✓ حزمة AWS: ${path.relative(root, tgz)} (${(fs.statSync(tgz).size / 1048576).toFixed(1)} MB) — الإصدار ${version}`);
console.log(`  sha256 ${sha256}`);
if (version.endsWith('-dirty')) console.log('! تعديلات غير ملتزمة في المستودع: التزم بها قبل نشر الإطلاق حتى يُعرف ما على الخادم.');
console.log('  التالي: docs/AWS-DEPLOYMENT.md §5 (رفع الحزمة إلى S3 ثم iris-deploy عبر SSM).');
