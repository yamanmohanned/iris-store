import forms from '@tailwindcss/forms';
import type { Config } from 'tailwindcss';
import { borderRadius, boxShadow, colors, fontFamily, fontSize, spacing } from './src/design/tokens';

/** درجات Tailwind الافتراضية المستخدمة، بقيمها التي صُمّم عليها المتجر */
const defaultShades = {
  amber: { 100: '#fef3c7' },
  emerald: { 800: '#065f46' },
  neutral: { 500: '#737373', 700: '#404040', 800: '#262626' },
  rose: { 100: '#ffe4e6', 300: '#fda4af' },
  slate: { 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8' },
  yellow: { 200: '#fef08a' },
};

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...colors, ...defaultShades },
      borderRadius,
      spacing,
      fontFamily,
      fontSize,
      // قيم Tailwind 3 التي صُمّم عليها المتجر (Tailwind 4 كبّر «sm» درجة)
      boxShadow: {
        ...boxShadow,
        sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        DEFAULT: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
      },
      // أدوات استخدمتها تصاميم Stitch (Tailwind 4) ولا توجد في Tailwind 3 — بدونها كانت تُتجاهل بصمت
      backdropBlur: { xs: '2px', sm: '4px', DEFAULT: '8px' },
      transitionDuration: { 400: '400ms' },
      inset: { '1/5': '20%' },
      backgroundImage: { radial: 'radial-gradient(var(--tw-gradient-stops))' },
    },
  },
  plugins: [
    // بعض شاشات Stitch استُخدمت مع forms plugin بشكل أساسي (base)؛ نفعّله بنمط class
    // ونُطبّق أنماطه الأساسية على الصفحات التي تحتاجه فقط (انظر styles/forms-base.css).
    forms({ strategy: 'class' }),
  ],
} satisfies Config;
