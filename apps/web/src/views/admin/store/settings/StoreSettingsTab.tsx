'use client';

import { GOVERNORATES, type DeliveryZone } from '@iris/shared';
import { catalogApi } from '@/lib/adminApi';
import { useState } from 'react';
import { ImageField } from '@/components/admin/ImageField';
import { Button, Card, Field, inputClass, ReadOnlyNotice } from '@/components/admin/ui';
import { Icon } from '@/components/common/Icon';
import { useCatalog } from '@/data/catalog';
import { cn } from '@/lib/cn';
import { DEFAULT_HERO_IMAGE } from '@/views/mobile/home/MobileHome';
import { useAdminAuth } from '@/state/adminAuth';
import { useCatalogEditor } from '../useCatalogEditor';
import { SettingsHeader } from './SettingsLayout';

const digits = (v: string) => v.replace(/[^\d]/g, '');

/** إعدادات البيع: التوصيل، واتساب وإنستغرام، غلاف الرئيسية، القسائم. */
export default function StoreSettingsTab() {
  const { settings } = useCatalog();
  const readOnly = !useAdminAuth().can('settings', 'edit');
  const { commit, saving } = useCatalogEditor();
  const [fee, setFee] = useState(String(settings.shippingFee));
  const [threshold, setThreshold] = useState(String(settings.freeShippingThreshold));
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp ?? '');
  const [instagram, setInstagram] = useState(settings.instagram ?? '');
  const [phone, setPhone] = useState(settings.phone ?? '');
  const [email, setEmail] = useState(settings.email ?? '');
  const [address, setAddress] = useState(settings.address ?? '');
  const [zones, setZones] = useState<Record<string, { fee: string; disabled: boolean }>>(() =>
    Object.fromEntries(
      GOVERNORATES.map((g) => {
        const z = settings.deliveryZones?.[g.value];
        return [g.value, { fee: z?.fee === undefined ? '' : String(z.fee), disabled: !!z?.disabled }];
      }),
    ),
  );
  const [hero, setHero] = useState(settings.heroImage ?? '');
  const [coupons, setCoupons] = useState(() =>
    Object.entries(settings.coupons).map(([code, c]) => ({ code, percent: String(c.percent), label: c.label })),
  );

  const save = () =>
    commit(
      () =>
        catalogApi.saveStore({
          shippingFee: Number(digits(fee) || 0),
          freeShippingThreshold: Number(digits(threshold) || 0),
          whatsapp: digits(whatsapp),
          instagram: instagram.trim().replace(/^@/, ''),
          phone: digits(phone),
          email: email.trim(),
          address: address.trim(),
          deliveryZones: Object.fromEntries(
            Object.entries(zones)
              .map(([name, z]): [string, DeliveryZone] => [
                name,
                { ...(z.fee.trim() !== '' ? { fee: Number(digits(z.fee) || 0) } : {}), ...(z.disabled ? { disabled: true } : {}) },
              ])
              .filter(([, z]) => Object.keys(z).length),
          ),
          heroImage: hero,
          coupons: Object.fromEntries(
            coupons
              .filter((c) => c.code.trim() && Number(c.percent) > 0)
              .map((c) => [
                c.code.trim().toUpperCase(),
                { percent: Math.min(90, Number(digits(c.percent))), label: c.label.trim() || `خصم ${c.percent}%` },
              ]),
          ),
        }),
      'تم حفظ الإعدادات',
    );

  return (
    <>
      <SettingsHeader
        title="المتجر والتوصيل"
        description="أجور التوصيل، أرقام التواصل التي تظهر للزبائن، غلاف الصفحة الرئيسية على الهاتف، وقسائم الخصم."
        actions={
          !readOnly && (
            <Button icon="check" busy={saving} onClick={() => void save()}>
              حفظ الإعدادات
            </Button>
          )
        }
      />
      {readOnly && <ReadOnlyNotice />}
      <fieldset disabled={readOnly} className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">التوصيل</h2>
          <Field label="أجور التوصيل (د.ع)">
            <input className={inputClass} dir="ltr" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
          </Field>
          <Field label="توصيل مجاني للطلبات من (د.ع)" hint="اكتب 0 لإيقاف التوصيل المجاني.">
            <input className={inputClass} dir="ltr" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </Field>
          <Field
            label="رقم واتساب المتجر"
            hint="بالصيغة الدولية بلا أصفار، مثل 9647701234567. تفتح به أزرار «اطلب عبر واتساب» برسالة جاهزة فيها اسم القطعة ورمزها."
          >
            <input className={inputClass} dir="ltr" inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          </Field>
          <Field label="حساب إنستغرام" hint="اسم الحساب فقط، مثل iris_st0re1 — يظهر في صفحة «تواصل معنا» وأسفل الموقع.">
            <input
              className={inputClass}
              dir="ltr"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="iris_st0re1"
            />
          </Field>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">بيانات التواصل العامة</h2>
          <p className="font-body-sm text-body-sm text-muted-rosewood">
            تظهر للزبائن في «تواصل معنا» وأسفل الموقع. هذه الأرقام غير رقم دخولك الخاص (يُضبط من «حسابي») ولا يظهر ذلك الرقم في الموقع أبداً.
          </p>
          <Field label="هاتف الاتصال" hint="اتركه فارغاً لاستخدام رقم واتساب. بالصيغة الدولية، مثل 9647701234567.">
            <input className={inputClass} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="البريد الإلكتروني">
            <input className={inputClass} dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="العنوان" hint="اختياري: عنوان المتجر أو نقطة الاستلام.">
            <input className={inputClass} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </Card>

        <Card className="flex flex-col gap-3 xl:col-span-2">
          <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">التوصيل حسب المحافظة</h2>
          <p className="font-body-sm text-body-sm text-muted-rosewood">
            اترك الأجور فارغة لاستخدام الأجور العامة ({Number(digits(fee) || 0).toLocaleString('en-US')} د.ع)، أو اكتب أجوراً خاصة بالمحافظة.
            أوقف المحافظة إن لم يعد المتجر يوصل إليها.
          </p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {GOVERNORATES.map((g) => {
              const z = zones[g.value]!;
              return (
                <div key={g.value} className="flex items-center gap-2 rounded-xl bg-blush-surface/50 p-2.5">
                  <span className="w-24 shrink-0 font-label-md text-label-md font-semibold text-warm-ink">{g.value}</span>
                  <input
                    aria-label={`أجور التوصيل إلى ${g.value}`}
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="عام"
                    disabled={z.disabled}
                    className={cn(inputClass, 'min-w-0 flex-1 py-1.5')}
                    value={z.fee}
                    onChange={(e) => setZones({ ...zones, [g.value]: { ...z, fee: e.target.value } })}
                  />
                  <label className="flex shrink-0 items-center gap-1.5 font-label-sm text-label-sm text-muted-rosewood">
                    <input
                      type="checkbox"
                      checked={z.disabled}
                      onChange={(e) => setZones({ ...zones, [g.value]: { ...z, disabled: e.target.checked } })}
                      className="h-4 w-4 accent-imperial-burgundy"
                    />
                    موقوف
                  </label>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">غلاف الصفحة الرئيسية (الهاتف)</h2>
          <ImageField value={hero || DEFAULT_HERO_IMAGE} onChange={setHero} aspect="aspect-4/5 max-h-[360px]" />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">قسائم الخصم</h2>
          <p className="font-body-sm text-body-sm text-muted-rosewood">
            رموز الخصم تُحمَّل مع بيانات المتجر ويستطيع من يفحص الموقع قراءتها، فاستخدمها كرموز ترويج عامة (مثل رمز لمتابعي إنستغرام) لا كرموز
            سرية.
          </p>
          {coupons.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_80px_40px] items-center gap-2 sm:grid-cols-[1fr_80px_1.4fr_40px]">
              <input
                aria-label="رمز القسيمة"
                dir="ltr"
                className={cn(inputClass, 'py-2 uppercase')}
                value={c.code}
                placeholder="IRIS10"
                onChange={(e) => setCoupons(coupons.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))}
              />
              <input
                aria-label="النسبة"
                dir="ltr"
                inputMode="numeric"
                className={cn(inputClass, 'py-2')}
                value={c.percent}
                placeholder="%"
                onChange={(e) => setCoupons(coupons.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))}
              />
              <input
                aria-label="الوصف"
                className={cn(inputClass, 'col-span-2 py-2 sm:col-span-1')}
                value={c.label}
                placeholder="وصف يظهر للزبون"
                onChange={(e) => setCoupons(coupons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              />
              <button
                type="button"
                aria-label="حذف القسيمة"
                onClick={() => setCoupons(coupons.filter((_, j) => j !== i))}
                className="col-start-3 row-start-1 flex h-9 w-9 items-center justify-center rounded-lg text-semantic-error hover:bg-semantic-error-bg sm:col-start-4"
              >
                <Icon name="delete" className="text-[20px]" />
              </button>
            </div>
          ))}
          <Button
            variant="ghost"
            icon="add"
            className="self-start"
            onClick={() => setCoupons([...coupons, { code: '', percent: '10', label: '' }])}
          >
            إضافة قسيمة
          </Button>
        </Card>
      </fieldset>
    </>
  );
}
