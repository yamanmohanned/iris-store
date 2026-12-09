import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Mutex } from './mutex.js';
import type { DocumentStore } from './document-store.js';

/** First line of every data file in the PHP application (so a web server ignoring .htaccess never discloses it). */
export const IRIS_GUARD = '<?php http_response_code(404); exit; ?>\n';

const NAME = /^[A-Za-z0-9][A-Za-z0-9/_-]*$/;

/** Guarded-JSON files `<dir>/<name>.php`, atomic writes, one global mutex — byte-compatible with PHP `lib.php`. */
export class FileDocumentStore implements DocumentStore {
  private readonly mutex = new Mutex();
  private ready: Promise<void> | null = null;

  constructor(readonly dir: string) {}

  private async init(): Promise<void> {
    this.ready ??= fs.mkdir(this.dir, { recursive: true }).then(() => undefined);
    await this.ready;
  }

  private file(name: string): string {
    if (!NAME.test(name) || name.includes('..') || name.includes('//')) throw new Error(`invalid document name: ${name}`);
    return path.join(this.dir, `${name}.php`);
  }

  async read<T>(name: string): Promise<T | undefined> {
    let raw: string;
    try {
      raw = await fs.readFile(this.file(name), 'utf8');
    } catch {
      return undefined;
    }
    if (raw.startsWith(IRIS_GUARD)) raw = raw.slice(IRIS_GUARD.length);
    try {
      const value = JSON.parse(raw) as T | null;
      return value === null ? undefined : value;
    } catch {
      return undefined;
    }
  }

  async write(name: string, value: unknown): Promise<void> {
    await this.init();
    const file = this.file(name);
    const json = JSON.stringify(value, null, 4);
    if (json === undefined) throw new Error(`cannot serialise ${name}`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      await fs.writeFile(tmp, IRIS_GUARD + json, { mode: 0o640 });
      await fs.rename(tmp, file);
    } catch (e) {
      await fs.rm(tmp, { force: true });
      throw e;
    }
  }

  async remove(name: string): Promise<void> {
    await fs.rm(this.file(name), { force: true });
  }

  async exists(name: string): Promise<boolean> {
    try {
      await fs.access(this.file(name));
      return true;
    } catch {
      return false;
    }
  }

  async backup(name: string, keep = 30): Promise<void> {
    const src = this.file(name);
    try {
      await fs.access(src);
    } catch {
      return;
    }
    const dir = path.join(this.dir, 'backups');
    await fs.mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
    await fs.copyFile(src, path.join(dir, `${name}-${stamp}-${randomBytes(2).toString('hex')}.php`));
    const mine = (await fs.readdir(dir)).filter((f) => f.startsWith(`${name}-`) && f.endsWith('.php')).sort();
    for (const old of mine.slice(0, Math.max(0, mine.length - keep))) await fs.rm(path.join(dir, old), { force: true });
  }

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      await this.init();
      return fn();
    });
  }

  async writable(): Promise<boolean> {
    try {
      await this.init();
      await fs.access(this.dir, (await import('node:fs')).constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
}
