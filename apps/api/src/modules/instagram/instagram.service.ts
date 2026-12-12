import { Inject, Injectable } from '@nestjs/common';
import { DomainError, type IgFetched, type IgItem, type IgPost, type InstagramStatus } from '@iris/shared';
import { decrypt, encrypt } from '../../common/crypto.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { LIMITS, MB, type UploadKind } from '../uploads/sniff.js';
import { StorageService } from '../uploads/storage.service.js';

/** يُستبدل في الاختبارات بخادم إنستغرام وهمي. */
export const INSTAGRAM_FETCH = Symbol('INSTAGRAM_FETCH');

export const GRAPH = 'https://graph.instagram.com/v25.0';
const REFRESH_URL = 'https://graph.instagram.com/refresh_access_token';
const FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
const DAY = 24 * 60 * 60 * 1000;
const TOKEN_LIFETIME = 60 * DAY;
const MAX_IMAGE = 15 * MB;
const MAX_VIDEO = LIMITS.video;
const EXPIRED = 'انتهت صلاحية ربط إنستغرام أو أُلغي. أعد الربط من الإعدادات ← إنستغرام.';
const PURPOSE = 'instagram-token';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** نطاقات تنزيل الوسائط المسموحة (خوادم صور إنستغرام وفيسبوك فقط). */
export function allowedMediaHost(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && (u.hostname.endsWith('.cdninstagram.com') || u.hostname.endsWith('.fbcdn.net'));
  } catch {
    return false;
  }
}

/**
 * الاستيراد من إنستغرام عبر الواجهة الرسمية. الرمز يُحفظ مشفّراً في قاعدة البيانات ولا يخرج من الخادم،
 * والمتصفح لا يرسل أي رابط وسائط: الخادم يقرأ المنشور برقمه ثم ينزّل وسائطه من نطاقات إنستغرام فقط.
 */
@Injectable()
export class InstagramService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(INSTAGRAM_FETCH) private readonly fetcher: typeof fetch,
  ) {}

  private async graph(url: string): Promise<Json> {
    let res: Response;
    try {
      res = await this.fetcher(url, { signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new DomainError('تعذر الوصول إلى إنستغرام من الخادم. حاول بعد قليل.', 502);
    }
    const data = (await res.json().catch(() => null)) as Json | null;
    if (!res.ok || !data || data.error) {
      const code = Number(data?.error?.code);
      // 190 = رمز غير صالح أو منتهٍ (لا نستخدم 401 حتى لا تُفهم كانتهاء جلسة اللوحة)
      if (code === 190 || res.status === 401) throw new DomainError(EXPIRED, 409);
      throw new DomainError(`رد إنستغرام: ${String(data?.error?.message ?? `خطأ ${res.status}`).slice(0, 200)}`, 502);
    }
    return data;
  }

  private withToken(url: string, token: string): string {
    return `${url}${url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
  }

  /** الرمز الصالح، مع تجديده أسبوعياً تقريباً (يجب أن يكون عمره 24 ساعة على الأقل). */
  private async connection(): Promise<{ token: string; username: string }> {
    const c = await this.db.instagramConnection.findUnique({ where: { id: 1 } });
    if (!c) throw new DomainError('لم يُربط حساب إنستغرام بعد. اربطه من الإعدادات ← إنستغرام.', 409);
    let token: string;
    try {
      token = decrypt(c.tokenCipher, this.env.APP_SECRET, PURPOSE);
    } catch {
      // تغيّر APP_SECRET: الرمز المحفوظ لم يعد مقروءاً
      throw new DomainError(EXPIRED, 409);
    }
    if (Date.now() - c.refreshedAt.getTime() > 7 * DAY) {
      try {
        const r = await this.graph(`${REFRESH_URL}?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
        if (typeof r.access_token === 'string') {
          token = r.access_token;
          await this.db.instagramConnection.update({
            where: { id: 1 },
            data: {
              tokenCipher: encrypt(token, this.env.APP_SECRET, PURPOSE),
              refreshedAt: new Date(),
              expiresAt: new Date(Date.now() + Number(r.expires_in || TOKEN_LIFETIME / 1000) * 1000),
            },
          });
        }
      } catch (e) {
        // انتهاء الرمز نهائياً يُبلَّغ للمالك؛ أي خطأ مؤقت آخر لا يوقف الاستيراد
        if (e instanceof DomainError && e.message === EXPIRED) throw e;
      }
    }
    return { token, username: c.username };
  }

  async status(): Promise<InstagramStatus> {
    const c = await this.db.instagramConnection.findUnique({ where: { id: 1 } });
    return c
      ? {
          connected: true,
          username: c.username,
          accountType: c.accountType,
          connectedAt: c.connectedAt.toISOString(),
          expiresAt: c.expiresAt.toISOString(),
        }
      : { connected: false };
  }

  async connect(token: string): Promise<InstagramStatus> {
    const me = await this.graph(this.withToken(`${GRAPH}/me?fields=user_id,username,account_type`, token));
    const now = new Date();
    const data = {
      tokenCipher: encrypt(token, this.env.APP_SECRET, PURPOSE),
      userId: String(me.user_id ?? me.id ?? ''),
      username: String(me.username ?? ''),
      accountType: String(me.account_type ?? ''),
      connectedAt: now,
      refreshedAt: now,
      // رموز لوحة المطورين صالحة 60 يوماً؛ التجديد الأسبوعي يمدّها تلقائياً
      expiresAt: new Date(now.getTime() + TOKEN_LIFETIME),
    };
    await this.db.instagramConnection.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    return this.status();
  }

  async disconnect(): Promise<InstagramStatus> {
    await this.db.instagramConnection.deleteMany({});
    return { connected: false };
  }

  async media(after: string | undefined) {
    const c = await this.connection();
    const cursor = after && /^[A-Za-z0-9_\-=]{1,400}$/.test(after) ? `&after=${after}` : '';
    const data = await this.graph(this.withToken(`${GRAPH}/me/media?fields=${FIELDS}&limit=24${cursor}`, c.token));
    const posts = (Array.isArray(data.data) ? data.data : []).map(normalizePost);
    return { posts, next: data.paging?.next ? ((data.paging?.cursors?.after as string) ?? null) : null, username: c.username };
  }

  /** ينزّل الوسائط المختارة من منشور واحد (طلب لكل منشور حتى لا تطول المهلة). */
  async fetchPost(postId: string, childIds: string[]): Promise<IgFetched> {
    const c = await this.connection();
    const m = await this.graph(this.withToken(`${GRAPH}/${postId}?fields=${FIELDS}`, c.token));
    const raw: Json[] = m.media_type === 'CAROUSEL_ALBUM' ? (m.children?.data ?? []) : [m];
    const wanted = new Set(childIds.length ? childIds : raw.map((x) => String(x.id)));
    const chosen = raw.filter((x) => wanted.has(String(x.id)));
    if (!chosen.length) throw new DomainError('لم تُختر أي صورة أو فيديو من هذا المنشور.');
    const media: IgFetched['media'] = [];
    for (const x of chosen.slice(0, 12)) {
      const id = String(x.id);
      if (x.media_type === 'VIDEO') {
        const poster = x.thumbnail_url ? await this.save(String(x.thumbnail_url), 'image', MAX_IMAGE) : undefined;
        if (!x.media_url) {
          // الفيديو محجوب (حقوق موسيقى مثلاً): نكتفي بغلافه كصورة
          if (poster) media.push({ id, kind: 'image', url: poster });
          continue;
        }
        const url = await this.save(String(x.media_url), 'video', MAX_VIDEO);
        media.push({ id, kind: 'video', url, ...(poster ? { poster } : {}) });
      } else if (x.media_url) {
        media.push({ id, kind: 'image', url: await this.save(String(x.media_url), 'image', MAX_IMAGE) });
      }
    }
    if (!media.length) throw new DomainError('إنستغرام لم يتح تنزيل وسائط هذا المنشور.', 502);
    return { media, permalink: String(m.permalink ?? ''), caption: String(m.caption ?? '') };
  }

  /** وسائط إنستغرام قد تتجاوز حد الرفع اليدوي للصور (8MB)؛ حدها هنا 15MB. */
  private async save(url: string, kind: UploadKind, maxBytes: number): Promise<string> {
    return this.storage.store(await this.download(url, maxBytes), kind, maxBytes, { allowAbove: true });
  }

  /** تنزيل من نطاقات إنستغرام فقط، مع تتبع التحويلات يدوياً للتأكد من بقائها في نفس النطاقات. */
  private async download(url: string, maxBytes: number): Promise<Buffer> {
    let target = url;
    for (let hop = 0; hop < 4; hop++) {
      if (!allowedMediaHost(target)) throw new DomainError('رابط وسائط من خارج إنستغرام — رُفض لأسباب أمنية.', 502);
      const res = await this.fetcher(target, { redirect: 'manual', signal: AbortSignal.timeout(45_000) }).catch(() => null);
      if (!res) throw new DomainError('تعذر تنزيل الوسائط من إنستغرام. حاول مجدداً.', 502);
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        target = new URL(location, target).toString();
        continue;
      }
      if (!res.ok || !res.body) throw new DomainError(`تعذر تنزيل الوسائط من إنستغرام (${res.status}).`, 502);
      if (Number(res.headers.get('content-length') ?? 0) > maxBytes) throw new DomainError('ملف الوسائط أكبر من المسموح.', 413);
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > maxBytes) throw new DomainError('ملف الوسائط أكبر من المسموح.', 413);
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    }
    throw new DomainError('تحويلات كثيرة عند تنزيل الوسائط.', 502);
  }
}

export function normalizePost(m: Json): IgPost {
  const item = (x: Json): IgItem => ({
    id: String(x.id),
    type: x.media_type === 'VIDEO' ? 'VIDEO' : 'IMAGE',
    preview: String((x.media_type === 'VIDEO' ? x.thumbnail_url : x.media_url) ?? x.thumbnail_url ?? ''),
    available: Boolean(x.media_url),
    ...(x.media_type === 'VIDEO' && x.media_url ? { src: String(x.media_url) } : {}),
  });
  const children: Json[] = Array.isArray(m.children?.data) ? m.children.data : [];
  return {
    id: String(m.id),
    type: m.media_type === 'CAROUSEL_ALBUM' ? 'CAROUSEL_ALBUM' : m.media_type === 'VIDEO' ? 'VIDEO' : 'IMAGE',
    caption: String(m.caption ?? ''),
    permalink: String(m.permalink ?? ''),
    timestamp: String(m.timestamp ?? ''),
    items: m.media_type === 'CAROUSEL_ALBUM' ? children.map(item) : [item(m)],
  };
}
