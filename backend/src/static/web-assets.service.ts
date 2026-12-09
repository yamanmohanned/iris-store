import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { pageHeaders } from './page-headers.js';

interface Cached {
  mtimeMs: number;
  html: string;
  headers: Record<string, string>;
}

/** The built single-page app (`index.html`) and the security headers derived from it. Re-read when the file changes. */
@Injectable()
export class WebAssets {
  private readonly log = new Logger('Web');
  private cached: Cached | null = null;
  private warned = false;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get indexPath() {
    return path.join(this.config.webDir, 'index.html');
  }

  /** `null` when the frontend has not been built (API-only mode). */
  async index(): Promise<Cached | null> {
    try {
      const st = await fs.stat(this.indexPath);
      if (!this.cached || this.cached.mtimeMs !== st.mtimeMs) {
        const html = await fs.readFile(this.indexPath, 'utf8');
        this.cached = { mtimeMs: st.mtimeMs, html, headers: pageHeaders(html) };
      }
      return this.cached;
    } catch {
      if (!this.warned) {
        this.warned = true;
        this.log.warn(`no built frontend at ${this.indexPath} — serving the API only (run "npm run build" in the project root)`);
      }
      return null;
    }
  }
}
