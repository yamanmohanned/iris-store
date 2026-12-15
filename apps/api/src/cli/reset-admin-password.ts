/**
 * ONE-TIME script (delete after use): resets an admin's password.
 *   node apps/api/dist/cli/reset-admin-password.js
 * Prompts for the account (users are identified by `username`) and a new password (hidden input, never printed or stored).
 */
import { createDb } from '@iris/database';
import { PasswordService } from '../modules/auth/passwords.js';

try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

function ask(question: string, hidden: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error('Run this in an interactive terminal.'));
    process.stdout.write(question);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          process.stdout.write('\n');
          return process.exit(130);
        }
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') {
          value += ch;
          if (!hidden) process.stdout.write(ch);
        }
      }
    };
    stdin.on('data', onData);
  });
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const username = (await ask('Admin phone number / username: ', false)).trim().toLowerCase();
const password = await ask('New password (min 10 characters, hidden): ', true);
const confirm = await ask('Repeat new password: ', true);

if (password.length < 10) throw new Error('Password must be at least 10 characters.');
if (password !== confirm) throw new Error('Passwords do not match.');

const db = createDb(url);
try {
  const user = await db.user.findUnique({ where: { username } });
  if (!user) throw new Error(`No user found with username "${username}".`);
  const passwordHash = await new PasswordService().hash(password);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionVersion: { increment: 1 }, updatedAt: new Date() },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    // failed-login lockout lives in rate_limit_hits (per account and per IP)
    await tx.rateLimitHit.deleteMany({ where: { bucket: 'login-user', key: username } });
    await tx.rateLimitHit.deleteMany({ where: { bucket: 'login' } });
  });
  console.log(`Password reset for "${user.username}" (${user.role}). Old sessions ended and login lockout cleared.`);
} finally {
  await db.$disconnect();
}
