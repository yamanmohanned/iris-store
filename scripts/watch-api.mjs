/** وضع التطوير للخادم: tsc يبني عند كل تغيير، وNode يعيد التشغيل عند تغيّر dist. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../apps/api/', import.meta.url));
const tsc = spawn('npx', ['tsc', '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'], {
  cwd: api,
  stdio: 'inherit',
  shell: true,
});

const wait = setInterval(() => {
  if (!existsSync(`${api}dist/main.js`)) return;
  clearInterval(wait);
  const node = spawn(process.execPath, ['--watch', '--enable-source-maps', 'dist/main.js'], { cwd: api, stdio: 'inherit' });
  node.on('exit', (code) => process.exit(code ?? 0));
}, 500);

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => tsc.kill(signal));
