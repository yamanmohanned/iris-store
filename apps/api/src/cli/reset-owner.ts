/**
 * استرجاع حساب المالك إن ضاعت كلمة المرور:
 *   node apps/api/dist/cli/reset-owner.js
 * يحذف حساب المالك وجلساته ويطبع رمز إعداد جديداً. البيانات (الكتالوج والطلبات والموظفون) لا تُمس.
 */
import { createDb } from '@iris/database';
import { setupCode, sha256 } from '../common/crypto.js';
import { normalizeSetupCode } from '../modules/auth/setup.service.js';

// optional .env in the working directory (local runs); containers pass real environment variables
try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const db = createDb(url);
try {
  const code = process.env.OWNER_SETUP_CODE?.trim() || setupCode();
  await db.$transaction(async (tx) => {
    await tx.user.deleteMany({ where: { role: 'owner' } });
    const codeHash = sha256(normalizeSetupCode(code));
    await tx.ownerSetupCode.upsert({ where: { id: 1 }, create: { id: 1, codeHash }, update: { codeHash, createdAt: new Date() } });
  });
  console.log(`Owner account removed. Open /admin/login and use setup code: ${code}`);
} finally {
  await db.$disconnect();
}
