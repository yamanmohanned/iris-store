import { describe, expect, it } from 'vitest';
import {
  allows,
  cleanOrderInput,
  cleanPermissions,
  cleanProduct,
  cleanSettings,
  DomainError,
  mediaUrl,
  normalizeIraqiPhone,
  orderInputSchema,
  orderTotals,
  passwordProblem,
  productSchema,
} from '../src/index.js';

describe('كلمات المرور', () => {
  it('الضعيفة مرفوضة والقوية مقبولة', () => {
    for (const [pw, user] of [
      ['short1', ''],
      ['password123', ''],
      ['12345678', ''],
      ['abcdefgh', ''],
      ['aaaaaaaaaa', ''],
      ['owner-shop-77', 'owner'],
      ['x'.repeat(129), ''],
    ]) {
      expect(passwordProblem(pw, user), `${pw} يجب أن تُرفض`).not.toBeNull();
    }
    expect(passwordProblem('Garnet-Sky-71', 'owner')).toBeNull();
  });
});

describe('الصلاحيات', () => {
  it('التعديل يتضمن العرض، والقيم المجهولة تصبح none', () => {
    const p = cleanPermissions({ orders: 'edit', products: 'view', categories: 'admin', extra: 'edit' });
    expect(p).toEqual({ orders: 'edit', products: 'view', categories: 'none', settings: 'none' });
    expect(allows(p, 'orders', 'view')).toBe(true);
    expect(allows(p, 'products', 'edit')).toBe(false);
    expect(allows(p, 'categories', 'view')).toBe(false);
  });
});

describe('رقم الهاتف العراقي', () => {
  it('يُوحَّد أو يُرفض', () => {
    for (const v of ['07701234567', '+964 770 123 4567', '009647701234567', '7701234567'])
      expect(normalizeIraqiPhone(v)).toBe('07701234567');
    for (const v of ['0770123456', '06701234567', '', null, '07701234567x9']) expect(normalizeIraqiPhone(v)).toBeNull();
  });
});

describe('روابط الصور', () => {
  it('مسار داخلي أو https فقط، بلا ما يكسر السمات', () => {
    for (const ok of ['/images/instagram/swan-box.jpg', '/uploads/2026/10/abcdef.webp', 'https://cdn.example.com/a.jpg?x=1', ''])
      expect(mediaUrl(ok)).toBe(ok);
    for (const bad of [
      '//evil.example/x.png',
      '/\\evil.example/x.png',
      'javascript:alert(1)',
      'http://plain.example/x.jpg',
      '/images/x.jpg" onerror="x',
      '/images/a b.jpg',
      '/images/../api/data/orders.php',
      '/<svg>',
    ])
      expect(() => mediaUrl(bad), bad).toThrow(DomainError);
  });
});

describe('الطلب', () => {
  const valid = {
    customer: { name: 'زبونة', phone: '+964 770 123 4567' },
    delivery: { governorate: 'بغداد', district: 'الكرادة', landmark: 'قرب الجسر', extra: 'x' },
    lines: [{ productId: 'p1', qty: '2', options: { metal: 'ذهبي', other: 'x' } }],
    couponCode: 'iris10',
    total: 1,
  };

  it('ينظّف الحقول ولا يقبل أسعاراً ولا حقولاً مجهولة', () => {
    expect(cleanOrderInput(valid)).toEqual({
      customer: { name: 'زبونة', phone: '07701234567' },
      delivery: { governorate: 'بغداد', district: 'الكرادة', neighborhood: '', landmark: 'قرب الجسر' },
      payment: 'cod',
      lines: [{ productId: 'p1', qty: 2, options: { metal: 'ذهبي' } }],
      couponCode: 'IRIS10',
    });
  });

  it('رسائل الرفض كما في المتجر', () => {
    const msg = (patch: Record<string, unknown>) => orderInputSchema.safeParse({ ...valid, ...patch }).error?.issues[0]?.message;
    expect(msg({ customer: { name: 'ا', phone: '07701234567' } })).toBe('يرجى إدخال الاسم الكامل للمستلم.');
    expect(msg({ customer: { name: 'زبونة', phone: '123' } })).toBe('رقم الهاتف غير صحيح (مثال: 07701234567).');
    expect(msg({ payment: 'card' })).toBe('طريقة الدفع غير مدعومة.');
    expect(msg({ lines: [] })).toBe('السلة فارغة أو تحتوي قطعاً أكثر من المسموح.');
    expect(msg({ lines: [{ productId: 'p1', qty: 11 }] })).toBe('الكمية خارج النطاق المسموح.');
  });

  it('الخصم والتوصيل والإجمالي', () => {
    expect(orderTotals(20000, 10, { shippingFee: 5000, freeShippingThreshold: 0 })).toEqual({
      discount: 2000,
      afterDiscount: 18000,
      shipping: 5000,
      total: 23000,
    });
    expect(orderTotals(60000, 0, { shippingFee: 5000, freeShippingThreshold: 50000 }).shipping).toBe(0);
  });
});

describe('المنتج والإعدادات', () => {
  it('ينظّف المنتج: حدود وقيم مجهولة وافتراضات', () => {
    const p = cleanProduct({
      id: 'p1',
      slug: 'قلادة-1',
      name: '  قلادة\u0007  ',
      category: 'necklaces',
      price: '8000',
      stock: 2.4,
      image: '/a.jpg',
      oldPrice: 0,
      badge: 'hacked',
      swatches: ['gold', 'gold', 'pink'],
      customColors: [{ name: 'نبيذي', hex: '#7A0F2B' }],
    });
    expect(p.name).toBe('قلادة');
    expect(p.shortName).toBe('قلادة');
    expect([p.price, p.stock]).toEqual([8000, 2]);
    expect(p.gallery).toEqual(['/a.jpg']);
    expect(p.oldPrice).toBeUndefined();
    expect(p.badge).toBeUndefined();
    expect(p.swatches).toEqual(['gold']);
    expect(p.customColors).toEqual([{ name: 'نبيذي', hex: '#7a0f2b' }]);
    expect(productSchema.safeParse({ ...p, price: -1 }).error?.issues[0]?.message).toBe('سعر المنتج «قلادة» خارج النطاق المسموح.');
  });

  it('منتج بلا سعر لا يظهر للزبائن: يُقبل مخفياً فقط', () => {
    const base = { id: 'p2', slug: 'ring-1', name: 'خاتم', category: 'c', price: 0, stock: 1 };
    expect(() => cleanProduct(base)).toThrow('حدّد سعر المنتج «خاتم» قبل إظهاره للزبائن، أو أبقِه مخفياً.');
    expect(cleanProduct({ ...base, hidden: true })).toMatchObject({ price: 0, hidden: true });
    expect(cleanProduct({ ...base, price: 3500 }).price).toBe(3500);
  });

  it('القسائم تُوحَّد حروفها ونسبتها محدودة', () => {
    expect(cleanSettings({ coupons: { ' iris10 ': { percent: 10, label: 'x' } }, instagram: '@iris_st0re1' })).toMatchObject({
      coupons: { IRIS10: { percent: 10, label: 'x' } },
      instagram: 'iris_st0re1',
    });
    expect(() => cleanSettings({ coupons: { AB: { percent: 95 } } })).toThrow(DomainError);
  });
});
