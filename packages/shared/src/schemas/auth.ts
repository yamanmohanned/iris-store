import { fail } from '../errors.js';
import { cleanPermissions, passwordProblem, USERNAME_PATTERN, type Permissions } from '../permissions.js';
import { RESET_PHRASE, type ResetMode } from '../reset.js';
import { boolDoc, cleaned, doc, objectDoc, str, textDoc } from './fields.js';

const normalizeUsername = (v: unknown) =>
  String(v ?? '')
    .trim()
    .toLowerCase();
const password = (v: unknown) => (typeof v === 'string' ? v : '');

export const loginSchema = cleaned({ username: textDoc(120), password: textDoc(1024) }, (raw) => ({
  username: normalizeUsername(raw.username).slice(0, 120),
  password: password(raw.password).slice(0, 1024),
}));

export const changePasswordSchema = cleaned({ current: textDoc(1024), next: textDoc(128) }, (raw) => ({
  current: password(raw.current).slice(0, 1024),
  next: password(raw.next),
}));

/** إعداد حساب المالك أول مرة برمز الإعداد المطبوع في سجل الخادم. */
export const ownerSetupSchema = cleaned({ code: textDoc(20), name: textDoc(60), username: textDoc(32), password: textDoc(128) }, (raw) => {
  const code = str(raw.code, 40)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!code) fail('رمز الإعداد مطلوب.');
  const name = String(raw.name ?? '').trim();
  if (name.length < 2 || name.length > 60) fail('الاسم مطلوب (حتى 60 حرفاً).');
  const username = normalizeUsername(raw.username);
  if (!USERNAME_PATTERN.test(username)) fail('اسم الدخول من 3 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً أو (. _ -).');
  const pass = password(raw.password);
  const problem = passwordProblem(pass, username);
  if (problem) fail(problem);
  return { code, name, username, password: pass };
});

export interface StaffFields {
  username: string;
  name: string;
  title: string;
  /** فارغة عند التعديل = تبقى كلمة المرور الحالية */
  password: string;
  permissions: Permissions;
  active: boolean;
}

export const staffSchema = cleaned(
  {
    username: textDoc(32),
    name: textDoc(60),
    title: textDoc(40),
    password: textDoc(128),
    permissions: objectDoc(),
    active: boolDoc(),
  },
  (raw): StaffFields => {
    const username = normalizeUsername(raw.username);
    if (!USERNAME_PATTERN.test(username)) fail('اسم الدخول من 3 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً أو (. _ -).');
    const name = String(raw.name ?? '').trim();
    if (name.length < 2 || name.length > 60) fail('اسم الموظف مطلوب (حتى 60 حرفاً).');
    const title = String(raw.title ?? '').trim();
    if (title.length > 40) fail('المسمى الوظيفي أطول من 40 حرفاً.');
    return {
      username,
      name,
      title,
      password: password(raw.password),
      permissions: cleanPermissions(raw.permissions),
      active: raw.active !== false,
    };
  },
);

export const resetSchema = cleaned(
  { mode: doc({ type: 'string', enum: ['empty', 'starter'] }), confirm: textDoc(60), password: textDoc(1024) },
  (raw) => ({
    mode: (raw.mode === 'starter' ? 'starter' : 'empty') as ResetMode,
    confirmed: typeof raw.confirm === 'string' && raw.confirm.trim() === RESET_PHRASE,
    password: password(raw.password).slice(0, 1024),
  }),
);

export const instagramConnectSchema = cleaned({ token: textDoc(600) }, (raw) => {
  const token = typeof raw.token === 'string' ? raw.token.trim() : '';
  if (!/^[A-Za-z0-9_\-.|]{40,600}$/.test(token)) fail('رمز الوصول غير صالح. انسخه كاملاً من لوحة مطوري Meta.');
  return { token };
});

export const instagramFetchSchema = cleaned({ id: textDoc(30), childIds: doc({ type: 'array', items: { type: 'string' } }) }, (raw) => {
  const id = String(raw.id ?? '');
  if (!/^\d{5,30}$/.test(id)) fail('رقم المنشور غير صالح.');
  const childIds = Array.isArray(raw.childIds) ? raw.childIds.map(String).slice(0, 50) : [];
  return { id, childIds };
});
