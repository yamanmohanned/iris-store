// Copies the single-source-of-truth data files from the frontend (seed catalog, static-page SEO) into dist/assets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(here, '../dist/assets');
fs.mkdirSync(out, { recursive: true });
for (const [from, to] of [
  ['src/data/seed.json', 'seed.json'],
  ['src/data/seoPages.json', 'seo-pages.json'],
]) {
  fs.copyFileSync(path.join(root, from), path.join(out, to));
}
console.log('assets copied to', path.relative(process.cwd(), out));
