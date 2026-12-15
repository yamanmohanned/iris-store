import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/config.module.js';

/** مزوّد الرسائل: عنوان الإرسال والنص. يرمي عند الفشل (الخدمة تلتقط وتسجّل). */
export interface SmsProvider {
  send(to: string, text: string): Promise<void>;
}

const TIMEOUT_MS = 10_000;

/** Twilio: SMS_API_KEY = "AccountSID:AuthToken"، SMS_SENDER = رقم أو معرّف نصي أو خدمة رسائل (MG…). */
class TwilioProvider implements SmsProvider {
  constructor(
    private readonly credentials: string,
    private readonly sender: string,
  ) {}

  async send(to: string, text: string): Promise<void> {
    const sid = this.credentials.split(':')[0];
    const body = new URLSearchParams({ To: to, Body: text });
    body.set(/^MG[0-9a-f]{32}$/i.test(this.sender) ? 'MessagingServiceSid' : 'From', this.sender);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(this.credentials).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
  }
}

/** بوابة محلية عامة: POST JSON {to, from, text} إلى SMS_API_URL مع Bearer. يُعدَّل هذا الصنف إن اختلف شكل طلب البوابة. */
class HttpProvider implements SmsProvider {
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly sender: string,
  ) {}

  async send(to: string, text: string): Promise<void> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, from: this.sender, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`SMS gateway responded ${res.status}`);
  }
}

export interface SentSms {
  to: string;
  text: string;
}

/**
 * إرسال الرسائل القصيرة خلف واجهة واحدة؛ المزوّد من SMS_PROVIDER. لا يرمي أبداً (فشل الإرسال يُسجَّل فقط) حتى
 * لا يُعرف من الاستجابة هل الرقم مسجَّل. في التطوير (`console`) يُطبع الرمز في السجل ولا يُرسل شيء؛
 * وفي الإنتاج لا يُطبع نص أي رسالة، وبلا مزوّد حقيقي لا تُرسل الرسائل ويُسجَّل خطأ.
 */
@Injectable()
export class SmsService {
  private readonly log = new Logger('Sms');
  private readonly provider: SmsProvider | null;
  /** آخر الرسائل (التطوير والاختبار فقط). */
  readonly outbox: SentSms[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {
    const { SMS_PROVIDER: kind, SMS_API_KEY: key, SMS_SENDER: sender, SMS_API_URL: url } = env;
    this.provider =
      kind === 'twilio' && key && sender
        ? new TwilioProvider(key, sender)
        : kind === 'http' && key && sender && url
          ? new HttpProvider(url, key, sender)
          : null;
    if (!this.provider && env.NODE_ENV === 'production') {
      this.log.error(
        'SMS_PROVIDER is not configured: password-reset codes cannot be delivered. Set SMS_PROVIDER, SMS_API_KEY and SMS_SENDER.',
      );
    }
  }

  /** true إن سُلِّمت الرسالة للمزوّد (أو طُبعت في التطوير). */
  async send(to: string, text: string): Promise<boolean> {
    if (this.provider) {
      try {
        await this.provider.send(to, text);
        return true;
      } catch (err) {
        this.log.error({ err: err instanceof Error ? err.message : String(err) }, 'SMS delivery failed');
        return false;
      }
    }
    if (this.env.NODE_ENV === 'production') return false;
    this.outbox.push({ to, text });
    if (this.outbox.length > 50) this.outbox.shift();
    this.log.warn(`[dev SMS → ${to}] ${text}`);
    return true;
  }
}

@Global()
@Module({ providers: [SmsService], exports: [SmsService] })
export class SmsModule {}
