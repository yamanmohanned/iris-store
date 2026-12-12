#!/usr/bin/env node
/**
 * Finds Tailwind class names written in the components that produced no CSS (Tailwind ignores unknown classes silently):
 * a typo, a token missing from tailwind.config.ts, or a utility renamed between Tailwind versions. Those were the cause of
 * font-size and shadow differences between pages in the original store.
 *
 * Works on the production build, so run `pnpm --filter @iris/web build` first.
 *   node scripts/dead-classes.mjs      exit code 1 when a dead class exists
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const cssDir = path.join(ROOT, '.next', 'static');
if (!fs.existsSync(cssDir)) {
  console.error('No build found. Run `pnpm --filter @iris/web build` first.');
  process.exit(2);
}

// words that appear inside code strings and are not classes
const IGNORE = new Set(['text', 'from', 'col', 'order', 'animate-in', 'outline-variant', 'order-number-val']);

const walk = (dir, accept, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, accept, out);
    else if (accept.test(entry.name)) out.push(p);
  }
  return out;
};

const sources = walk(path.join(ROOT, 'src'), /\.tsx$/);
const tokenUse = new Map();
for (const file of sources) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    const str = m[2];
    if (!/[a-z]-/.test(str) || str.length > 2000) continue;
    for (const t of str.split(/\s+/)) {
      if (!t || t.includes('${') || /[^\w\-:/.[\]()#%,'!&>*@+=~]/.test(t) || !/^!?-?[a-z@[]/.test(t)) continue;
      if (!tokenUse.has(t)) tokenUse.set(t, new Set());
      tokenUse.get(t).add(path.relative(ROOT, file));
    }
  }
}

const css = walk(cssDir, /\.css$/)
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');
const unescape = (x) => x.replace(/\\([0-9a-fA-F]{1,6}) ?/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1');
const generated = new Set();
for (const m of css.matchAll(/\.((?:[\w-]|\\[0-9a-fA-F]{1,6} ?|\\.)+)/g)) generated.add(unescape(m[1]));

const UTILITY =
  /^(!?-?)([a-z0-9-]+:)*(text|font|leading|tracking|bg|from|via|to|border|ring|shadow|rounded|p[xytrbls]?|m[xytrbls]?|w|h|min|max|gap|space|top|left|right|bottom|inset|z|opacity|grid|col|row|items|justify|self|place|object|aspect|translate|scale|rotate|blur|backdrop|decoration|underline|outline|divide|animate|duration|ease|delay|cursor|select|whitespace|shrink|grow|basis)(-|$)/;
const dead = [...tokenUse.keys()].filter((t) => {
  const base = t.replace(/^!/, '');
  if (IGNORE.has(base) || generated.has(base) || !UTILITY.test(base)) return false;
  if (/^space-(xs|sm|md|lg|xl|2xl|3xl)$/.test(base)) return false; // spacing token names, not classes
  return !css.includes('.' + base.split(':').pop());
});

if (dead.length) {
  console.error('Tailwind classes that generate no CSS:');
  for (const t of dead.sort()) console.error(`  ${t.padEnd(36)} ${[...tokenUse.get(t)].join(', ')}`);
  process.exit(1);
}
console.log(`✓ no dead Tailwind classes (${tokenUse.size} strings checked)`);
