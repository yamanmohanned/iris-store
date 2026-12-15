/** دخول بالهاتف، تغيير كلمة المرور الإجباري، بذر المدير من البيئة، واسترجاع كلمة المرور بالرسائل القصيرة. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OWNER, startStore, type Client, type Store } from './harness.js';

const PHONE_LOCAL = '07701234567';
const PHONE = '+9647701234567';
const codeFrom = (text: string) => /(\d{6})/.exec(text)![1]!;

describe('الدخول بالهاتف والاسترجاع بالرسائل القصيرة', () => {
  let store: Store;
  let owner: Client;
  beforeAll(async () => {
    store = await startStore();
    owner = await store.owner();
  });
  afterAll(async () => {
    await store?.close();
  });

  it('تغيير الهاتف يطلب كلمة المرور الحالية ويخزّنه بصيغة E.164', async () => {
    expect((await owner.post('/auth/phone', { current: 'wrong-password-1', phone: PHONE_LOCAL })).status).toBe(400);
    expect((await owner.post('/auth/phone', { current: OWNER.password, phone: '12345' })).status).toBe(400);
    const ok = await owner.post('/auth/phone', { current: OWNER.password, phone: '+964 770 123 4567' });
    expect(ok.status).toBe(200);
    expect((await store.db.user.findUniqueOrThrow({ where: { username: OWNER.username } })).phone).toBe(PHONE);
    expect((await owner.get('/auth/me')).data.admin.phone).toBe(PHONE);
  });

  it('الدخول برقم الهاتف بأي صيغة عراقية', async () => {
    for (const [i, id] of [PHONE_LOCAL, '0770 123 4567', '+964 770 123 4567', '009647701234567'].entries()) {
      const c = store.client(`10.20.0.${i + 1}`);
      const r = await c.post('/auth/login', { identifier: id, password: OWNER.password });
      expect(r.status, id).toBe(200);
      expect(r.data.admin.username).toBe(OWNER.username);
    }
  });

  it('رسالة واحدة عامة لكل فشل، وبعد 5 محاولات من عنوان واحد 429', async () => {
    const c = store.client('10.21.0.1');
    const a = await c.post('/auth/login', { identifier: PHONE_LOCAL, password: 'Wrong-pass-123' });
    const b = await c.post('/auth/login', { identifier: '07800000000', password: 'Wrong-pass-123' });
    expect(a.status).toBe(401);
    expect(b.data).toEqual(a.data);
    for (let i = 0; i < 3; i++) await c.post('/auth/login', { identifier: PHONE_LOCAL, password: `Wrong-pass-${i}` });
    expect((await c.post('/auth/login', { identifier: PHONE_LOCAL, password: OWNER.password })).status).toBe(429);
  });

  describe('نسيت كلمة المرور', () => {
    it('الرد واحد سواء كان الرقم مسجلاً أم لا، والرمز لا يُرسل لغير المسجل', async () => {
      const known = await store.client('10.22.0.1').post('/auth/forgot-password', { phone: PHONE_LOCAL });
      const unknown = await store.client('10.22.0.2').post('/auth/forgot-password', { phone: '07809999999' });
      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(unknown.data).toEqual(known.data);
      expect(store.sms.filter((m) => m.to === '+9647809999999')).toHaveLength(0);
      expect(store.sms.filter((m) => m.to === PHONE)).toHaveLength(1);
    });

    it('يخزّن بصمة الرمز فقط، وصلاحيته 10 دقائق', async () => {
      const code = codeFrom(store.sms.at(-1)!.text);
      const row = await store.db.passwordReset.findFirstOrThrow();
      expect(row.codeHash).not.toContain(code);
      expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
      const minutes = (row.expiresAt.getTime() - row.sentAt.getTime()) / 60_000;
      expect(Math.round(minutes)).toBe(10);
    });

    it('إعادة الإرسال خلال 60 ثانية لا ترسل رسالة ثانية', async () => {
      const before = store.sms.length;
      const again = await store.client('10.22.0.3').post('/auth/forgot-password', { phone: PHONE_LOCAL });
      expect(again.status).toBe(200);
      expect(store.sms.length).toBe(before);
      expect(again.data.resendAfter).toBe(60);
    });

    // الحد (3 طلبات في الساعة لكل رقم) يُفرَّغ بين الحالات لنختبر كل حالة وحدها
    beforeEach(async () => {
      await store.db.rateLimitHit.deleteMany({ where: { bucket: { in: ['reset-phone', 'reset-ip'] } } });
    });

    it('5 رموز خاطئة تُبطل الرمز حتى لو جاء السادس صحيحاً', async () => {
      await store.db.passwordReset.updateMany({ data: { sentAt: new Date(Date.now() - 120_000) } });
      const send = await store.client('10.22.0.4').post('/auth/forgot-password', { phone: PHONE_LOCAL });
      expect(send.status).toBe(200);
      const code = codeFrom(store.sms.at(-1)!.text);
      const wrong = code === '000000' ? '111111' : '000000';
      const c = store.client('10.22.0.5');
      for (let i = 0; i < 5; i++) {
        const r = await c.post('/auth/reset-password', {
          phone: PHONE_LOCAL,
          code: wrong,
          password: 'New-Strong-Pass-1',
          confirm: 'New-Strong-Pass-1',
        });
        expect(r.status).toBe(400);
      }
      const late = await c.post('/auth/reset-password', {
        phone: PHONE_LOCAL,
        code,
        password: 'New-Strong-Pass-1',
        confirm: 'New-Strong-Pass-1',
      });
      expect(late.status).toBe(400);
      expect(await store.db.passwordReset.count()).toBe(0);
    });

    it('رمز منتهي الصلاحية يُرفض', async () => {
      await store.db.passwordReset.deleteMany();
      await store.client('10.22.0.6').post('/auth/forgot-password', { phone: PHONE_LOCAL });
      const code = codeFrom(store.sms.at(-1)!.text);
      await store.db.passwordReset.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      const r = await store
        .client('10.22.0.7')
        .post('/auth/reset-password', { phone: PHONE_LOCAL, code, password: 'New-Strong-Pass-1', confirm: 'New-Strong-Pass-1' });
      expect(r.status).toBe(400);
    });

    it('الرمز الصحيح يعيّن كلمة المرور، ينهي كل الجلسات، ويُستهلك مرة واحدة', async () => {
      await store.db.passwordReset.deleteMany();
      await store.client('10.22.0.8').post('/auth/forgot-password', { phone: PHONE_LOCAL });
      const code = codeFrom(store.sms.at(-1)!.text);
      const c = store.client('10.22.0.9');
      const weak = await c.post('/auth/reset-password', { phone: PHONE_LOCAL, code, password: 'short', confirm: 'short' });
      expect(weak.status).toBe(400);
      const mismatch = await c.post('/auth/reset-password', {
        phone: PHONE_LOCAL,
        code,
        password: 'New-Strong-Pass-1',
        confirm: 'New-Strong-Pass-2',
      });
      expect(mismatch.status).toBe(400);
      const sessionsBefore = await store.db.session.count();
      expect(sessionsBefore).toBeGreaterThan(0);
      const ok = await c.post('/auth/reset-password', {
        phone: PHONE_LOCAL,
        code,
        password: 'New-Strong-Pass-1',
        confirm: 'New-Strong-Pass-1',
      });
      expect(ok.status).toBe(200);
      expect(await store.db.session.count()).toBe(0);
      expect((await owner.get('/auth/me')).data.admin).toBeNull();
      expect(store.sms.at(-1)!.text).toContain('تم تغيير كلمة مرور');
      const again = await c.post('/auth/reset-password', {
        phone: PHONE_LOCAL,
        code,
        password: 'Another-Strong-9',
        confirm: 'Another-Strong-9',
      });
      expect(again.status).toBe(400);
      const login = await store.client('10.22.0.10').post('/auth/login', { identifier: PHONE_LOCAL, password: 'New-Strong-Pass-1' });
      expect(login.status).toBe(200);
    });

    it('الحد لكل رقم: أكثر من 3 طلبات في الساعة ← 429', async () => {
      const phone = '07811111111';
      let last = 200;
      for (let i = 0; i < 4; i++) last = (await store.client(`10.23.0.${i + 1}`).post('/auth/forgot-password', { phone })).status;
      expect(last).toBe(429);
    });
  });
});

describe('بذر المدير الأول من البيئة', () => {
  let store: Store;
  beforeAll(async () => {
    store = await startStore({
      env: { ADMIN_EMAIL: 'Owner@Example-Shop.iq', ADMIN_PHONE: '0750 111 2222', ADMIN_INITIAL_PASSWORD: 'Initial-Pass-2026' },
    });
    // التهيئة تجري عند بدء التطبيق على قاعدة فارغة؛ الاختبار يعيد التشغيل المنطقي يدوياً
    await store.app.get((await import('../src/modules/auth/setup.service.js')).SetupService).onApplicationBootstrap();
  });
  afterAll(async () => {
    await store?.close();
  });

  it('ينشئ المالك بكلمة مرور مجزّأة وقيد التغيير الإجباري، ولا يبقى رمز إعداد', async () => {
    const user = await store.db.user.findFirstOrThrow({ where: { role: 'owner' } });
    expect(user.email).toBe('owner@example-shop.iq');
    expect(user.phone).toBe('+9647501112222');
    expect(user.mustChangePassword).toBe(true);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(user)).not.toContain('Initial-Pass-2026');
    expect((await store.client().get('/auth/me')).data.setupRequired).toBe(false);
  });

  it('قبل التغيير: كل مسار إدارة مرفوض (403) عدا تغيير كلمة المرور', async () => {
    const c = store.client('10.30.0.1');
    const login = await c.post('/auth/login', { identifier: 'owner@example-shop.iq', password: 'Initial-Pass-2026' });
    expect(login.status).toBe(200);
    expect(login.data.admin.mustChangePassword).toBe(true);
    for (const path of ['/admin/catalog', '/admin/orders', '/admin/staff']) expect((await c.get(path)).status, path).toBe(403);
    expect((await c.post('/auth/password', { current: 'Initial-Pass-2026', next: 'short' })).status).toBe(400);
    expect((await c.post('/auth/password', { current: 'Initial-Pass-2026', next: 'Initial-Pass-2026' })).status).toBe(400);
    const ok = await c.post('/auth/password', { current: 'Initial-Pass-2026', next: 'My-Own-Strong-Pass-7' });
    expect(ok.status).toBe(200);
    expect((await c.get('/admin/orders')).status).toBe(200);
    expect((await c.get('/auth/me')).data.admin.mustChangePassword).toBe(false);
  });
});
