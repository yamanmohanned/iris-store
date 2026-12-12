'use client';

import { cn } from '@/lib/cn';
import { formatNumber } from '@iris/shared';

/** رسوم بيانية خفيفة (SVG وCSS بلا مكتبة) لصفحات تحليلات المالك. كلها تعرض بيانات فعلية تُمرَّر إليها. */

export interface ColumnPoint {
  /** نص قصير تحت العمود (يُعرض لبعض الأعمدة فقط حتى لا يزدحم) */
  label: string;
  value: number;
  /** نص التلميح عند المرور بالمؤشر/القراءة الصوتية */
  title: string;
}

/** أعمدة رأسية: الزمن من اليسار إلى اليمين. بلا بيانات (كلها صفر) يعرض سطراً هادئاً بدل رسم فارغ. */
export function ColumnChart({ points, height = 180, ariaLabel }: { points: ColumnPoint[]; height?: number; ariaLabel: string }) {
  const max = Math.max(0, ...points.map((p) => p.value));
  const W = 720;
  const padTop = 8;
  const padBottom = 22;
  const innerH = height - padTop - padBottom;
  const slot = W / Math.max(1, points.length);
  const bar = Math.max(2, Math.min(28, slot * 0.62));
  // نعرض ~6 تسميات موزعة على المحور
  const step = Math.max(1, Math.ceil(points.length / 6));

  return (
    <div dir="ltr" className="w-full">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1="0"
            x2={W}
            y1={padTop + innerH * (1 - t)}
            y2={padTop + innerH * (1 - t)}
            className="stroke-hairline-burgundy"
            strokeWidth="1"
          />
        ))}
        <line x1="0" x2={W} y1={padTop + innerH} y2={padTop + innerH} className="stroke-outline-variant" strokeWidth="1" />
        {points.map((p, i) => {
          const h = max > 0 ? (p.value / max) * innerH : 0;
          const x = i * slot + (slot - bar) / 2;
          return (
            <g key={i}>
              <title>{p.title}</title>
              <rect
                x={x}
                y={padTop + innerH - h}
                width={bar}
                height={Math.max(h, p.value > 0 ? 2 : 0)}
                rx="3"
                className="fill-imperial-burgundy"
              />
              {(i % step === 0 || i === points.length - 1) && (
                <text x={i * slot + slot / 2} y={height - 6} textAnchor="middle" className="fill-muted-rosewood" fontSize="11">
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {max === 0 && (
        <p dir="rtl" className="mt-1 text-center font-label-sm text-label-sm text-muted-rosewood">
          لا مبيعات في هذه الفترة.
        </p>
      )}
    </div>
  );
}

export interface BarRow {
  label: string;
  value: number;
  /** نص يظهر بجانب القيمة (مثل «3 طلبات») */
  note?: string;
  /** نص القيمة المعروض؛ الافتراضي الرقم بصيغة لاتينية */
  display?: string;
}

/** قائمة أشرطة أفقية نسبةً لأكبر قيمة. */
export function HBarList({ rows, tone = 'burgundy' }: { rows: BarRow[]; tone?: 'burgundy' | 'gold' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-label-md text-label-md text-warm-ink">{r.label}</span>
            <span className="shrink-0 font-label-md text-label-md tabular-nums text-deep-oxblood">
              {r.display ?? formatNumber(r.value)}
              {r.note && <span className="ms-2 font-label-sm text-label-sm text-muted-rosewood">{r.note}</span>}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-blush-surface" role="presentation">
            <div
              className={cn('h-full rounded-full', tone === 'gold' ? 'bg-royal-gold' : 'bg-imperial-burgundy')}
              style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
