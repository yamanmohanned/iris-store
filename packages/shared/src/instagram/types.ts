/** أشكال البيانات المتبادلة بين لوحة الإدارة وواجهة إنستغرام في الخادم. */

export interface InstagramStatus {
  connected: boolean;
  username?: string;
  accountType?: string;
  connectedAt?: string;
  expiresAt?: string;
}

export interface IgItem {
  id: string;
  type: 'IMAGE' | 'VIDEO';
  /** صورة المعاينة (غلاف الفيديو للفيديو) */
  preview: string;
  /** false عندما يحجب إنستغرام ملف الفيديو (موسيقى محمية مثلاً) */
  available: boolean;
  /** ملف الفيديو نفسه (لفحص لقطاته في المتصفح قبل الاستيراد) */
  src?: string;
}

export interface IgPost {
  id: string;
  type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  caption: string;
  permalink: string;
  timestamp: string;
  items: IgItem[];
}

export interface IgMediaPage {
  posts: IgPost[];
  next: string | null;
  username: string;
}

export interface IgFetched {
  media: Array<{ id: string; kind: 'image' | 'video'; url: string; poster?: string }>;
  permalink: string;
  caption: string;
}
