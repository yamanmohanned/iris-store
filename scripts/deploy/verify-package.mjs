#!/usr/bin/env node
/**
 * يفحص حزمة الاستضافة قبل أن تُرفع (release/hosting + الملفان المضغوطان). يفشل عند أي من:
 *   • بيانات تشغيل داخل الحزمة (طلبات، عملاء، جلسات، صور مرفوعة، نسخ احتياطية) أو ملفات تطوير (.env، .git، خرائط المصدر، سجلات)
 *   • كلمة مرور حقيقية أو مفتاح أو رمز وصول في أي ملف نصي (config.php يجب أن يبقى بالقيم الفارغة/CHANGE-ME)
 *   • CSP في .htaccess لا يطابق بصمة سكربت الإقلاع في index.html (الصفحة تُحجب كلها حينها)
 *   • ملف zip فيه مسارات ‎./‎ أو ‎..‎ أو صلاحيات غير 644/755، أو لا يطابق مجلد الحزمة، أو حزمة التحديث تحتوي config.php
 *
 *   node scripts/deploy/verify-package.mjs [--allow-password]
 *   (يُشغَّل تلقائياً في نهاية «npm run package»)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageHeaders } from './csp.mjs';
import { listZip, readZipEntry } from './zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// ما يُسمح بوجوده داخل مجلدات البيانات في الحزمة (كل ما عداه بيانات تشغيل)
const DATA_ALLOWED = new Set(['.htaccess', 'index.html', 'catalog.seed.json']);
const UPLOADS_ALLOWED = new Set(['.htaccess', 'index.html']);
const REQUIRED = [
  'index.html',
  '.htaccess',
  'api/index.php',
  'api/lib.php',
  'api/config.php',
  'api/.htaccess',
  'api/.user.ini',
  'api/seo-pages.json',
  'api/inc/users.php',
  'api/inc/media.php',
  'api/inc/seo.php',
  'api/data/.htaccess',
  'api/data/index.html',
  'api/data/catalog.seed.json',
  'uploads/.htaccess',
  'uploads/index.html',
];
// NOTICE.md: ترخيص مكتبة MediaPipe المرفقة (الخادم يمنع عرض .md أصلاً)
const FORBIDDEN = /(^|\/)(\.env[^/]*|\.git[^/]*|node_modules|\.dev-data|[^/]+\.map|[^/]+\.(log|sql|bak|tmp|sh|ts|tsx|pem|key)|(?!NOTICE\.md$)[^/]+\.md)$/i;
const TEXT = /(^|\.)(html|php|ini|json|txt|xml|webmanifest|htaccess|js|mjs|css|svg)$|^\.htaccess$/i;

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'مفتاح خاص'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'مفتاح AWS'],
  [/\bIG[A-Z]{1,2}[A-Za-z0-9_-]{60,}/, 'رمز وصول إنستغرام'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}/, 'رمز GitHub'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'رمز Slack'],
  [/\bsk-[A-Za-z0-9_-]{32,}/, 'مفتاح API'],
  [/Iris-Dev-2026|Test-Shop-Pass-91/, 'كلمة مرور تطوير/اختبار'],
];
// ملاحظة: النص demo1234 يظهر في الحزمة لسببين غير سرّيين: قائمة كلمات المرور الممنوعة (permissions.ts / users.php)، وكلمة العرض
// التجريبي داخل المتصفح (demoApi، بلا خادم، لا تُحمَّل على الاستضافة). لذلك لا يُعدّ وحده خللاً.

function files(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...files(dir, r));
    else out.push(r);
  }
  return out;
}

export function verifyPackage({ dir, zip, updateZip, allowPassword = false }) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const list = files(dir).sort();
  const set = new Set(list);

  for (const r of REQUIRED) if (!set.has(r)) bad(`ملف ناقص في الحزمة: ${r}`);

  for (const f of list) {
    if (FORBIDDEN.test(f)) bad(`ملف تطوير أو بيانات لا يُرفع: ${f}`);
    if (f.startsWith('api/data/') && !DATA_ALLOWED.has(f.slice('api/data/'.length))) bad(`بيانات تشغيل داخل الحزمة: ${f}`);
    if (f.startsWith('uploads/') && !UPLOADS_ALLOWED.has(f.slice('uploads/'.length))) bad(`ملف مرفوع داخل الحزمة: ${f}`);
  }

  // config.php: بلا بيانات اعتماد حقيقية
  const cfgFile = path.join(dir, 'api/config.php');
  if (fs.existsSync(cfgFile)) {
    const cfg = fs.readFileSync(cfgFile, 'utf8');
    if (!allowPassword && !/'admin_password' => 'CHANGE-ME'/.test(cfg)) bad("api/config.php: admin_password ليس 'CHANGE-ME'");
    if (!allowPassword && !/'notify_email' => ''/.test(cfg)) bad('api/config.php: notify_email غير فارغ');
    if (!/defined\('IRIS_API'\)/.test(cfg)) bad('api/config.php: حارس IRIS_API مفقود (يجب ألا يُنفَّذ مباشرة)');
  }

  // أسرار ومفاتيح في أي ملف نصي، وأسطر CRLF
  for (const f of list) {
    if (!TEXT.test(path.basename(f)) && path.basename(f) !== '.htaccess') continue;
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const [re, what] of SECRETS) if (re.test(text)) bad(`${what} داخل ${f}`);
    if (text.includes('\r') && /\.(php|htaccess|ini|html|json|txt|xml)$/i.test(f)) bad(`نهايات أسطر CRLF في ${f} (الاستضافة لينكس)`);
  }

  // CSP مطابقة لبصمة سكربت الإقلاع في index.html المبني
  if (set.has('index.html') && set.has('.htaccess')) {
    const csp = pageHeaders(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))['Content-Security-Policy'];
    const ht = fs.readFileSync(path.join(dir, '.htaccess'), 'utf8');
    if (!ht.includes(`Header always set Content-Security-Policy "${csp}"`)) bad('CSP في .htaccess لا تطابق بصمة سكربت الإقلاع في index.html');
    if (ht.includes('@iris-security-headers')) bad('.htaccess: علامة الترويسات لم تُستبدل');
    if (!/Strict-Transport-Security/.test(ht)) bad('.htaccess: HSTS مفقود');
  }

  // ملفات zip
  const checkZip = (file, label, withConfig) => {
    if (!file || !fs.existsSync(file)) return bad(`ملف ${label} غير موجود`);
    const entries = listZip(file);
    const names = new Set();
    for (const e of entries) {
      if (/^(\.\/|\/)|\.\.|\\/.test(e.name)) bad(`${label}: مسار غير آمن ${e.name}`);
      const isDir = e.name.endsWith('/');
      const wantMode = isDir ? 0o040755 : 0o100644;
      if (e.mode !== wantMode) bad(`${label}: صلاحيات ${e.name} = ${e.mode.toString(8)} (المطلوب ${wantMode.toString(8)})`);
      if (!isDir) names.add(e.name);
    }
    const expected = new Set(list.filter((f) => withConfig || f !== 'api/config.php'));
    for (const n of expected) if (!names.has(n)) bad(`${label}: ينقصه ${n}`);
    for (const n of names) if (!expected.has(n)) bad(`${label}: فيه ما ليس في الحزمة ${n}`);
    // محتوى config.php داخل الـ zip نفسه
    if (withConfig) {
      const cfg = readZipEntry(file, 'api/config.php');
      if (!cfg) bad(`${label}: api/config.php مفقود`);
      else if (!allowPassword && !/'admin_password' => 'CHANGE-ME'/.test(cfg.toString('utf8'))) bad(`${label}: config.php فيه كلمة مرور`);
    } else if (names.has('api/config.php')) bad(`${label}: حزمة التحديث تحتوي api/config.php وستمسح إعدادات المالك`);
  };
  checkZip(zip, 'iris-store-hosting.zip', true);
  checkZip(updateZip, 'iris-store-update.zip', false);

  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const releaseDir = path.join(root, 'release');
  const problems = verifyPackage({
    dir: path.join(releaseDir, 'hosting'),
    zip: path.join(releaseDir, 'iris-store-hosting.zip'),
    updateZip: path.join(releaseDir, 'iris-store-update.zip'),
    allowPassword: process.argv.includes('--allow-password'),
  });
  if (problems.length) {
    console.error(`✗ فحص الحزمة فشل (${problems.length}):`);
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }
  console.log('✓ فحص الحزمة سليم: لا بيانات تشغيل ولا أسرار، CSP مطابقة، صلاحيات 644/755، وحزمة التحديث بلا config.php');
}
