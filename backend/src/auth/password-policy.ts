import { asciiLower, mbLen } from '../common/validators.js';

// prettier-ignore
const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword',
  '12345678', '123456789', '1234567890', '0123456789', '11111111', '00000000', '12341234', '12121212',
  '11223344', '12344321', '87654321', 'qwertyui', 'qwerty12', 'qwerty123', 'qwertyuiop', '1q2w3e4r',
  '1q2w3e4r5t', '1qaz2wsx', 'qazwsxedc', 'asdfghjk', 'asdf1234', 'zxcvbnm1', 'iloveyou', 'iloveyou1',
  'admin123', 'admin1234', 'admin12345', 'administrator', 'welcome1', 'welcome123', 'letmein1',
  'changeme', 'change-me', 'demo1234', 'abc12345', 'abcd1234', 'aa123456', 'a1234567', '12345abc',
  'iris1234', 'iris12345', 'irisstore', 'iris-store', 'irisstore1', 'store123', 'store1234', 'shop1234',
  'baghdad1', 'baghdad123', 'iraq1234', 'iraq12345', 'football', 'superman', 'sunshine', 'princess',
  'trustno1', 'dragon123', 'monkey123', 'master123',
]);

/** Ascending or descending runs of [a-z0-9] such as 12345678, abcdefgh, 98765432 (digits wrap 9→0). */
function isSequence(s: string): boolean {
  if (!/^[a-z0-9]+$/.test(s) || s.length < 2) return false;
  const step = (a: string, b: string) => (a === '9' && b === '0' ? 1 : a === '0' && b === '9' ? -1 : b.charCodeAt(0) - a.charCodeAt(0));
  const first = step(s[0], s[1]);
  if (first !== 1 && first !== -1) return false;
  for (let i = 1; i < s.length - 1; i++) if (step(s[i], s[i + 1]) !== first) return false;
  return true;
}

/** Reason a new password is rejected, or null when acceptable (PHP `iris_password_problem`). */
export function passwordProblem(password: string, username = ''): string | null {
  const len = mbLen(password);
  if (len < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  if (len > 128) return 'كلمة المرور أطول من 128 حرفاً.';
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'كلمة المرور هذه شائعة ويسهل تخمينها. اختر كلمة أقوى.';
  if (/^(.)\1+$/su.test(password)) return 'كلمة المرور لا يصح أن تكون حرفاً واحداً مكرراً.';
  if (isSequence(lower)) return 'كلمة المرور لا يصح أن تكون أرقاماً أو حروفاً متتالية.';
  const user = asciiLower(username.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''));
  if (Buffer.byteLength(user) >= 3 && lower.includes(user)) return 'كلمة المرور لا يصح أن تحتوي اسم الدخول.';
  return null;
}
