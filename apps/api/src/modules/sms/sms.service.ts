import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/config.module.js';

/**
 * إرسال الرسائل القصيرة (رمز استرجاع كلمة المرور وإشعار تغييرها) خلف واجهة واحدة.
 * المزوّد يُختار بالمتغيرات: SMS_PROVIDER = console | twilio | http
 *  - console: يطبع الرسالة في سجل الخادم (للتطوير فقط؛ هو الافتراضي خارج الإنتاج).
 *  - twilio : SMS_API_KEY = "AccountSID:AuthToken"، SMS_SENDER = رقم Twilio أو اسم مرسل معتمد.
 *  - http   : بوابة محلية: يُرسل POST بصيغة JSON إلى SMS_API_URL بترويسة Bearer SMS_API_KEY:
 *             { "from": SMS_SENDER, "to": "+9647...", "text": "..." } وأي رد 2xx يعني النجاح.
 * في الإنتاج بلا مزوّد لا تُرسل أي رسالة (ولا يُطبع الرمز في السجل).
 */
export interface SmsProvider {
  readonly name: string;
  send(to: string, text: string): Promise<void>;
}

export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  private readonly log = new Logger('Sms');
  send(to: string, text: string): Promise<void> {
    this.log.warn(`[DEV SMS → ${to}] ${text}`);
    return Promise.resolve();
  }
}

export class TwilioSmsProvider implements SmsProvider {
  readonly name = 'twilio';
  constructor(
    private readonly credentials: string,
    private readonly sender: string,
  ) {}
  async send(to: string, text: string): Promise<void> {
    const [sid] = this.credentials.split(':');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid ?? '')}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(this.credentials).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: this.sender, Body: text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
  }
}

export class HttpSmsProvider implements SmsProvider {
  readonly name = 'http';
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly sender: string,
  ) {}
  async send(to: string, text: string): Promise<void> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.sender, to, text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`SMS gateway responded ${res.status}`);
  }
}

export function createSmsProvider(env: Env): SmsProvider | null {
  const provider = env.SMS_PROVIDER ?? (env.NODE_ENV === 'production' ? undefined : 'console');
  if (provider === 'console') return new ConsoleSmsProvider();
  if (provider === 'twilio' && env.SMS_API_KEY?.includes(':') && env.SMS_SENDER)
    return new TwilioSmsProvider(env.SMS_API_KEY, env.SMS_SENDER);
  if (provider === 'http' && env.SMS_API_URL && env.SMS_API_KEY && env.SMS_SENDER)
    return new HttpSmsProvider(env.SMS_API_URL, env.SMS_API_KEY, env.SMS_SENDER);
  return null;
}

@Injectable()
export class SmsService {
  private readonly log = new Logger('Sms');
  private readonly provider: SmsProvider | null;

  constructor(@Inject(ENV) env: Env) {
    this.provider = createSmsProvider(env);
    if (!this.provider)
      this.log.warn('SMS is not configured (SMS_PROVIDER / SMS_API_KEY / SMS_SENDER): password reset codes cannot be sent.');
  }

  get configured(): boolean {
    return this.provider !== null;
  }

  /** لا يرمي أبداً: فشل الإرسال يُسجَّل فقط حتى لا يكشف الرد وجود الرقم. true عند النجاح. */
  async send(to: string, text: string): Promise<boolean> {
    if (!this.provider) return false;
    try {
      await this.provider.send(to, text);
      return true;
    } catch (err) {
      this.log.error({ err, provider: this.provider.name }, 'SMS delivery failed');
      return false;
    }
  }
}

@Global()
@Module({ providers: [SmsService], exports: [SmsService] })
export class SmsModule {}
