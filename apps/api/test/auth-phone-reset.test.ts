/** دخول بالهاتف، كلمة المرور المؤقتة، استعادة كلمة المرور برسالة قصيرة، تغيير الهاتف، والزرع من البيئة. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsService } from '../src/modules/sms/sms.service.js';
import { OWNER, startStore, type Client, type Store } from './harness.js';

let store: Store;
let owner: Client;
let sms: SmsService;
const PHONE = '+9647701234567';
const lastCode = (to = PHONE) => {
  const msg = [...sms.outbox].reverse().find((m) => m.to === to && /\d{6}/.test(m.text));
  return /(\d{6})/.exec(msg?.text ?? '')?.[1] ?? '';
};
const flush = () => new Promise((r) => setTimeout(r, 30));
let ip = 0;
const fresh = () => store.client(`10.77.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`);

beforeAll(async () => {
  store = await startStore();
  sms = store.app.get(SmsService);
  owner = await store.owner();
});
afterAll(async () => {
  await store?.close();
});

describe('هاتف الحساب', () => {
  it('يُحفظ بصيغة E.164 فريداً، ويُرفض بلا كلمة المرور الحالية', async () => {
    expect((await owner.post('/auth/phone', { phone: '0770 123 4567', password: 'wrong-pass-123' })).status).toBe(400);
    const ok = await owner.post('/auth/phone', { phone: '0770 123 4567', password: OWNER.password });
    expect(ok.status).toBe(200);
    expect(ok.data.admin.phone).toBe(PHONE);
    expect((await owner.post('/auth/phone', { phone: '12345', password: OWNER.password })).status).toBe(400);
  });

  it('الدخول بالهاتف بصيغ مختلفة وبكلمة المرور', async () => {
    for (const form of ['07701234567', '+964 770 123 4567', '00964 7701234567', '770 123 4567']) {
      const reply = await fresh().login(form, OWNER.password);
      expect(reply.status, form).toBe(200);
      expect(reply.data.admin.username).toBe(OWNER.username);
    }
    expect((await fresh().login(OWNER.username, OWNER.password)).status).toBe(200);
    const bad = await fresh().login('07701234567', 'wrong-password-1');
    expect(bad.status).toBe(401);
    expect(bad.data.error).toBe('رقم الهاتف أو كلمة المرور غير صحيحة.');
  });

  it('الهاتف الخاص لا يظهر في إعدادات المتجر العامة ولا في الكتالوج العام', async () => {
    const pub = await store.client('10.77.9.9').get('/catalog');
    expect(JSON.stringify(pub.data)).not.toMatch(/9647701234567|07701234567/);
    expect(JSON.stringify(pub.data)).not.toContain('mustChangePassword');
  });
});

describe('استعادة كلمة المرور برسالة قصيرة', () => {
  it('الرد واحد سواء كان الرقم مسجَّلاً أم لا، ولا رسالة لغير المسجَّل', async () => {
    const before = sms.outbox.length;
    const known = await fresh().post('/auth/password-reset/request', { phone: '07701234567' });
    const unknown = await fresh().post('/auth/password-reset/request', { phone: '07809998877' });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.data).toEqual(unknown.data);
    await flush();
    expect(sms.outbox.slice(before).map((m) => m.to)).toEqual([PHONE]);
  });

  it('لا يُحفظ الرمز نفسه، وله صلاحية 10 دقائق', async () => {
    const row = await store.db.passwordResetCode.findFirstOrThrow();
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(lastCode());
    const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
    expect(ttl).toBeGreaterThan(9.9 * 60_000);
    expect(ttl).toBeLessThanOrEqual(10 * 60_000 + 1000);
  });

  it('انتظار 60 ثانية قبل رمز ثانٍ لنفس الرقم (بنفس الرد)', async () => {
    const before = sms.outbox.length;
    const again = await fresh().post('/auth/password-reset/request', { phone: PHONE });
    expect(again.status).toBe(200);
    await flush();
    expect(sms.outbox.length).toBe(before);
  });

  it('5 محاولات خاطئة تلغي الرمز حتى لو جاء السادس صحيحاً', async () => {
    const code = lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await fresh().post('/auth/password-reset/confirm', {
        phone: PHONE,
        code: wrong,
        password: 'Brand-New-Pass-77',
        confirm: 'Brand-New-Pass-77',
      });
      expect(r.status).toBe(400);
    }
    const last = await fresh().post('/auth/password-reset/confirm', {
      phone: PHONE,
      code,
      password: 'Brand-New-Pass-77',
      confirm: 'Brand-New-Pass-77',
    });
    expect(last.status).toBe(400);
    expect(await store.db.passwordResetCode.count()).toBe(0);
  });

  it('الرمز المنتهي يُرفض', async () => {
    await store.db.passwordResetCode.deleteMany();
    const user = await store.db.user.findFirstOrThrow();
    await store.db.rateLimitHit.deleteMany({ where: { bucket: { startsWith: 'reset-' } } });
    expect((await fresh().post('/auth/password-reset/request', { phone: PHONE })).status).toBe(200);
    await flush();
    const code = lastCode();
    await store.db.passwordResetCode.update({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r = await fresh().post('/auth/password-reset/confirm', {
      phone: PHONE,
      code,
      password: 'Brand-New-Pass-77',
      confirm: 'Brand-New-Pass-77',
    });
    expect(r.status).toBe(400);
  });

  it('الرمز الصحيح يغيّر كلمة المرور وينهي كل الجلسات ويُستهلك مرة واحدة ويُرسل تنبيه', async () => {
    await store.db.rateLimitHit.deleteMany({ where: { bucket: { startsWith: 'reset-' } } });
    const session = fresh();
    expect((await session.login(OWNER.username, OWNER.password)).status).toBe(200);
    expect((await fresh().post('/auth/password-reset/request', { phone: PHONE })).status).toBe(200);
    await flush();
    const code = lastCode();
    const next = 'Brand-New-Pass-77';
    const mismatch = await fresh().post('/auth/password-reset/confirm', {
      phone: PHONE,
      code,
      password: next,
      confirm: 'Different-Pass-77',
    });
    expect(mismatch.status).toBe(400);
    const short = await fresh().post('/auth/password-reset/confirm', { phone: PHONE, code, password: 'short', confirm: 'short' });
    expect(short.status).toBe(400);
    const before = sms.outbox.length;
    const results = await Promise.all(
      [1, 2].map(() => fresh().post('/auth/password-reset/confirm', { phone: PHONE, code, password: next, confirm: next })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    await flush();
    expect(sms.outbox.slice(before).filter((m) => m.to === PHONE && !/\d{6}/.test(m.text))).toHaveLength(1);
    expect((await session.get('/auth/me')).data.admin).toBeNull();
    expect((await owner.get('/auth/me')).data.admin).toBeNull();
    expect((await fresh().login(OWNER.username, OWNER.password)).status).toBe(401);
    expect((await fresh().login('07701234567', next)).status).toBe(200);
  });

  it('طلبات كثيرة من عنوان واحد تُحدّ', async () => {
    const same = store.client('10.88.0.1');
    const replies = [];
    for (let i = 0; i < 12; i++)
      replies.push((await same.post('/auth/password-reset/request', { phone: `077000000${String(i).padStart(2, '0')}` })).status);
    expect(replies.filter((s) => s === 429).length).toBeGreaterThan(0);
  });
});

describe('كلمة مرور مؤقتة', () => {
  it('الحساب بكلمة مؤقتة لا يصل لأي مسار إداري حتى يغيّرها (10 أحرف على الأقل)', async () => {
    const seeded = await startStore({
      env: {
        ADMIN_USERNAME: 'Shop-Owner',
        ADMIN_NAME: 'صاحبة المتجر',
        ADMIN_PHONE: '0781 555 0102',
        ADMIN_INITIAL_PASSWORD: 'Initial-Temp-Pass-1',
      },
    });
    try {
      const me = await seeded.client('10.80.0.1').get('/auth/me');
      expect(me.data.setupRequired).toBe(false);
      const c = seeded.client('10.80.0.2');
      const login = await c.login('shop-owner', 'Initial-Temp-Pass-1');
      expect(login.status).toBe(200);
      expect(login.data.admin.mustChangePassword).toBe(true);
      expect(login.data.admin.phone).toBe('+9647815550102');
      for (const path of ['/admin/orders', '/admin/staff', '/admin/catalog']) {
        const r = await c.get(path);
        expect(r.status, path).toBe(403);
      }
      expect((await c.post('/auth/password', { current: 'Initial-Temp-Pass-1', next: 'short-pwd' })).status).toBe(400);
      expect((await c.post('/auth/password', { current: 'Initial-Temp-Pass-1', next: 'Chosen-By-Owner-9' })).status).toBe(200);
      expect((await c.get('/auth/me')).data.admin.mustChangePassword).toBe(false);
      expect((await c.get('/admin/orders')).status).toBe(200);
      // الرمز القديم لا يعمل والزرع لا يتكرر
      expect((await seeded.client('10.80.0.3').login('shop-owner', 'Initial-Temp-Pass-1')).status).toBe(401);
    } finally {
      await seeded.close();
    }
  });

  it('زرع بكلمة مرور ضعيفة يُهمَل ويبقى رمز الإعداد', async () => {
    const weak = await startStore({ env: { ADMIN_USERNAME: 'shop-owner', ADMIN_INITIAL_PASSWORD: 'password123' } });
    try {
      expect((await weak.client('10.81.0.1').get('/auth/me')).data.setupRequired).toBe(true);
    } finally {
      await weak.close();
    }
  });
});
