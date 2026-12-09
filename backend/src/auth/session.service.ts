import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { Mutex } from '../storage/mutex.js';

/** Absolute session life regardless of use (also the cookie Max-Age). */
export const SESSION_MAX_AGE = 14 * 24 * 3600;
export const SESSION_COOKIE = 'IRISADMIN';
const TOKEN = /^[a-f0-9]{48}$/;

export interface SessionRecord {
  uid: string;
  /** Account version at login: a password change or suspension bumps it and kills older sessions. */
  ver: number;
  since: number;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Server-side sessions: random 192-bit tokens, only their SHA-256 is stored (document `sessions`),
 * so a leaked data file cannot be replayed as a cookie.
 */
@Injectable()
export class SessionService {
  private sessions: Record<string, SessionRecord> | null = null;
  private readonly mutex = new Mutex();

  constructor(@Inject(DOCUMENT_STORE) private readonly store: DocumentStore) {}

  private async load(): Promise<Record<string, SessionRecord>> {
    this.sessions ??= (await this.store.read<Record<string, SessionRecord>>('sessions')) ?? {};
    return this.sessions;
  }

  private async persist(all: Record<string, SessionRecord>): Promise<void> {
    const cutoff = Math.floor(Date.now() / 1000) - SESSION_MAX_AGE;
    for (const [k, s] of Object.entries(all)) if (s.since < cutoff) delete all[k];
    await this.store.write('sessions', all);
  }

  static valid(token: string | null): token is string {
    return token !== null && TOKEN.test(token);
  }

  async create(uid: string, ver: number): Promise<string> {
    const token = randomBytes(24).toString('hex');
    await this.mutex.run(async () => {
      const all = await this.load();
      all[sha(token)] = { uid, ver, since: Math.floor(Date.now() / 1000) };
      await this.persist(all);
    });
    return token;
  }

  async get(token: string | null): Promise<SessionRecord | undefined> {
    if (!SessionService.valid(token)) return undefined;
    const s = (await this.load())[sha(token)];
    if (!s || Math.floor(Date.now() / 1000) - s.since > SESSION_MAX_AGE) return undefined;
    return s;
  }

  async destroy(token: string | null): Promise<void> {
    if (!SessionService.valid(token)) return;
    await this.mutex.run(async () => {
      const all = await this.load();
      if (all[sha(token)]) {
        delete all[sha(token)];
        await this.persist(all);
      }
    });
  }

  /** Keeps the current session valid after the account version changed (own password change). */
  async setVer(token: string, ver: number): Promise<void> {
    await this.mutex.run(async () => {
      const all = await this.load();
      const s = all[sha(token)];
      if (s) {
        s.ver = ver;
        await this.persist(all);
      }
    });
  }

  /** Drops every session of one account (used when a staff account is deleted). */
  async destroyAllFor(uid: string): Promise<void> {
    await this.mutex.run(async () => {
      const all = await this.load();
      let changed = false;
      for (const [k, s] of Object.entries(all)) if (s.uid === uid) (delete all[k], (changed = true));
      if (changed) await this.persist(all);
    });
  }

  /** Test helper: forget the in-memory copy so the next call re-reads the document. */
  invalidateCache(): void {
    this.sessions = null;
  }
}
