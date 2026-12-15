/** تلميح السجل عندما يتعذر الوصول إلى خادم البريد على منفذ تحجبه شركات الاستضافة (DigitalOcean وغيرها). */
import { describe, expect, it } from 'vitest';
import { smtpHint } from '../src/modules/notifications/notifications.service.js';

describe('smtpHint', () => {
  it.each([25, 465, 587])('ينصح بالمنفذ 2525 عند انقطاع الاتصال على المنفذ %i', (port) => {
    for (const code of ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET']) {
      expect(smtpHint(Object.assign(new Error('x'), { code }), port)).toContain('2525');
    }
  });

  it('لا تلميح للمنفذ 2525 ولا لمنفذ غير معروف الحجب', () => {
    expect(smtpHint({ code: 'ETIMEDOUT' }, 2525)).toBe('');
    expect(smtpHint({ code: 'ETIMEDOUT' }, 2587)).toBe('');
  });

  it('لا تلميح عندما يصل الاتصال ويُرفض الدخول أو الرسالة (خطأ آخر غير الانقطاع)', () => {
    expect(smtpHint({ code: 'EAUTH' }, 587)).toBe('');
    expect(smtpHint(new Error('plain'), 587)).toBe('');
    expect(smtpHint(null, 587)).toBe('');
    expect(smtpHint('timeout', 587)).toBe('');
  });
});
