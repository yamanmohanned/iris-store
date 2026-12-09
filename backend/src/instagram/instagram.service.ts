import fs from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import { fail, type Json } from '../common/fail.js';
import { isArr } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { UploadsService, type UploadKind } from '../uploads/uploads.service.js';
import { HTTP_FETCH, httpGet, tempName, type FetchLike } from './http-client.js';

const FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
const EXPIRED = 'انتهت صلاحية ربط إنستغرام أو أُلغي. أعد الربط من الإعدادات ← إنستغرام.';
const WEEK = 7 * 86400;

interface Connection {
  token: string;
  userId: string;
  username: string;
  accountType: string;
  connectedAt: string;
  refreshedAt: string;
  expiresAt: string;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Instagram import via the official Graph API (PHP `inc/instagram.php`). The token never leaves the server. */
@Injectable()
export class InstagramService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    @Inject(HTTP_FETCH) private readonly doFetch: FetchLike,
    private readonly uploads: UploadsService,
  ) {}

  private get graph() {
    return `${this.config.instagramGraphBase}/v25.0`;
  }

  private withToken(url: string, token: string) {
    return `${url}${url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
  }

  /** GET to the Graph API → decoded JSON; Graph errors become Arabic messages. */
  private async call(url: string): Promise<Json> {
    const res = await httpGet(this.doFetch, url, { maxBytes: 4 * 1024 * 1024, timeoutMs: 20_000 });
    if (res.status === 0) fail('تعذر الوصول إلى إنستغرام من الخادم. حاول بعد قليل.', 502);
    let data: Json | null = null;
    try {
      data = JSON.parse(res.body ?? '');
    } catch {
      data = null;
    }
    if (res.status !== 200 || !isArr(data) || (data as Json).error !== undefined) {
      const code = Number((data as Json | null)?.error?.code ?? 0);
      // 190 = invalid/expired token (not 401, which the panel would read as "admin session ended")
      if (code === 190 || res.status === 401) fail(EXPIRED, 409);
      const msg = (data as Json | null)?.error?.message !== undefined ? String((data as Json).error.message) : `خطأ ${res.status}`;
      fail(`رد إنستغرام: ${msg.slice(0, 200)}`, 502);
    }
    return data as Json;
  }

  async status(): Promise<Json> {
    const c = await this.store.read<Connection>('instagram');
    if (!c) return { connected: false };
    return { connected: true, username: c.username, accountType: c.accountType, connectedAt: c.connectedAt, expiresAt: c.expiresAt };
  }

  /** Current connection; refreshes the long-lived token about weekly (must be ≥ 24 h old). */
  private async connection(): Promise<Connection> {
    const c = await this.store.read<Connection>('instagram');
    if (!c) fail('لم يُربط حساب إنستغرام بعد. اربطه من الإعدادات ← إنستغرام.', 409);
    if (Date.now() / 1000 - Date.parse(c.refreshedAt) / 1000 > WEEK) {
      const res = await httpGet(this.doFetch, `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(c.token)}`, {
        maxBytes: 65536,
        timeoutMs: 20_000,
      });
      let data: Json | null = null;
      try {
        data = JSON.parse(res.body ?? '');
      } catch {
        data = null;
      }
      if (res.status === 200 && isArr(data) && (data as Json).access_token) {
        c.token = String((data as Json).access_token);
        c.refreshedAt = iso(Date.now());
        c.expiresAt = iso(Date.now() + (Number((data as Json).expires_in) || 60 * 86400) * 1000);
        await this.store.transaction(() => this.store.write('instagram', c));
      } else if (isArr(data) && Number((data as Json).error?.code) === 190) {
        fail(EXPIRED, 409);
      }
    }
    return c;
  }

  async connect(rawToken: unknown): Promise<Json> {
    const token = (typeof rawToken === 'string' ? rawToken : '').trim();
    if (!/^[A-Za-z0-9_\-.|]{40,600}$/.test(token)) fail('رمز الوصول غير صالح. انسخه كاملاً من لوحة مطوري Meta.');
    const me = await this.call(this.withToken(`${this.graph}/me?fields=user_id,username,account_type`, token));
    const now = Date.now();
    const conn: Connection = {
      token,
      userId: String(me.user_id ?? me.id ?? ''),
      username: String(me.username ?? ''),
      accountType: String(me.account_type ?? ''),
      connectedAt: iso(now),
      refreshedAt: iso(now),
      // developer-dashboard tokens last 60 days; the weekly refresh extends them
      expiresAt: iso(now + 60 * 86400_000),
    };
    await this.store.transaction(() => this.store.write('instagram', conn));
    return this.status();
  }

  async disconnect(): Promise<void> {
    await this.store.transaction(() => this.store.remove('instagram'));
  }

  private item(x: Json): Json {
    const video = x.media_type === 'VIDEO';
    const preview = video ? (x.thumbnail_url ?? '') : (x.media_url ?? '');
    const item: Json = { id: String(x.id), type: video ? 'VIDEO' : 'IMAGE', preview: String(preview), available: Boolean(x.media_url) };
    if (video && x.media_url) item.src = String(x.media_url);
    return item;
  }

  private normalize(m: Json): Json {
    const type = m.media_type ?? 'IMAGE';
    const items = type === 'CAROUSEL_ALBUM' ? (Array.isArray(m.children?.data) ? m.children.data : []).map((c: Json) => this.item(c)) : [this.item(m)];
    return {
      id: String(m.id),
      type: ['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'].includes(type) ? type : 'IMAGE',
      caption: m.caption !== undefined && m.caption !== null ? String(m.caption) : '',
      permalink: m.permalink !== undefined && m.permalink !== null ? String(m.permalink) : '',
      timestamp: m.timestamp !== undefined && m.timestamp !== null ? String(m.timestamp) : '',
      items,
    };
  }

  async media(after: unknown): Promise<Json> {
    const c = await this.connection();
    const cursor = typeof after === 'string' && /^[A-Za-z0-9_\-=]{1,400}$/.test(after) ? `&after=${after}` : '';
    const data = await this.call(this.withToken(`${this.graph}/me/media?fields=${FIELDS}&limit=24${cursor}`, c.token));
    const posts = (Array.isArray(data.data) ? data.data : []).map((m: Json) => this.normalize(m));
    const next = data.paging?.next && data.paging?.cursors?.after !== undefined ? data.paging.cursors.after : null;
    return { posts, next, username: c.username };
  }

  /** Only Instagram/Facebook CDN hosts over HTTPS may be downloaded. */
  static mediaHostAllowed(url: string): boolean {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      return host.endsWith('.cdninstagram.com') || host.endsWith('.fbcdn.net');
    } catch {
      return false;
    }
  }

  /** Downloads one media file (re-validating every redirect hop) into uploads and returns its URL. */
  private async download(url: string, kind: UploadKind, maxBytes: number): Promise<string> {
    await fs.mkdir(this.uploads.tmpDir, { recursive: true });
    const tmp = tempName(this.uploads.tmpDir);
    try {
      for (let hop = 0; hop < 4; hop++) {
        if (!InstagramService.mediaHostAllowed(url)) fail('رابط وسائط من خارج إنستغرام — رُفض لأسباب أمنية.', 502);
        const res = await httpGet(this.doFetch, url, { sink: tmp, maxBytes, timeoutMs: 45_000 });
        if (res.status >= 300 && res.status < 400 && res.location) {
          url = new URL(res.location, url).toString();
          continue;
        }
        if (res.status !== 200) fail(`تعذر تنزيل الوسائط من إنستغرام (${res.status}).`, 502);
        return await this.uploads.store(tmp, kind);
      }
      return fail('تحويلات كثيرة عند تنزيل الوسائط.', 502);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }

  /** Downloads the chosen media of ONE post. The client sends only ids; URLs come from Graph. */
  async fetchPost(body: Json): Promise<Json> {
    const id = body.id !== undefined && body.id !== null ? String(body.id) : '';
    if (!/^\d{5,30}$/.test(id)) fail('رقم المنشور غير صالح.');
    const c = await this.connection();
    const m = await this.call(this.withToken(`${this.graph}/${id}?fields=${FIELDS}`, c.token));
    const raw: Json[] = m.media_type === 'CAROUSEL_ALBUM' ? (Array.isArray(m.children?.data) ? m.children.data : []) : [m];
    const wanted = new Set<string>();
    if (isArr(body.childIds)) for (const cid of Array.isArray(body.childIds) ? body.childIds : Object.values(body.childIds)) wanted.add(String(cid));
    const media: Json[] = [];
    for (const x of raw.slice(0, 12)) {
      if (wanted.size && !wanted.has(String(x.id))) continue;
      if (x.media_type === 'VIDEO') {
        const poster = x.thumbnail_url ? await this.download(x.thumbnail_url, 'image', 15 * 1024 * 1024) : '';
        if (!x.media_url) {
          // blocked video (music rights, say): keep the cover as an image
          if (poster !== '') media.push({ id: String(x.id), kind: 'image', url: poster });
          continue;
        }
        const item: Json = { id: String(x.id), kind: 'video', url: await this.download(x.media_url, 'video', 40 * 1024 * 1024) };
        if (poster !== '') item.poster = poster;
        media.push(item);
      } else if (x.media_url) {
        media.push({ id: String(x.id), kind: 'image', url: await this.download(x.media_url, 'image', 15 * 1024 * 1024) });
      }
    }
    if (!media.length) fail(wanted.size ? 'لم تُختر أي صورة أو فيديو من هذا المنشور.' : 'إنستغرام لم يتح تنزيل وسائط هذا المنشور.', wanted.size ? 400 : 502);
    return { media, permalink: m.permalink !== undefined && m.permalink !== null ? String(m.permalink) : '', caption: m.caption !== undefined && m.caption !== null ? String(m.caption) : '' };
  }
}
