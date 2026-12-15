import { Global, Inject, Injectable, Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { formatNumber, type Order } from '@iris/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { ENV, type Env } from '../../config/config.module.js';

/** Outbound ports that some hosting providers (DigitalOcean for one) block on every server. */
const COMMONLY_BLOCKED_PORTS = new Set([25, 465, 587]);
const UNREACHABLE = new Set(['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'ESOCKET', 'EHOSTUNREACH', 'ENETUNREACH']);

/** A hint for the log when the mail server cannot be reached on a port that hosting providers like to block; otherwise empty. */
export function smtpHint(err: unknown, port: number): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (!COMMONLY_BLOCKED_PORTS.has(port) || !UNREACHABLE.has(code)) return '';
  return ' Some hosting providers (DigitalOcean, for example) block outbound SMTP ports 25, 465 and 587: set SMTP_PORT to 2525 or to another alternative port your mail provider offers.';
}

export function orderEmail(order: Order): { subject: string; text: string } {
  const d = order.delivery;
  const lines = order.lines.map((l) => `- ${l.name} × ${l.qty} = ${formatNumber(l.price * l.qty)} د.ع`).join('\n');
  return {
    subject: `طلب جديد #${order.id} — آيريس`,
    text:
      `طلب جديد #${order.id}\n\n` +
      `الزبون: ${order.customer.name}\nالهاتف: ${order.customer.phone}\n` +
      `العنوان: ${d.governorate} - ${d.district} - ${d.neighborhood} (${d.landmark})\n\n` +
      `${lines}\n\nالإجمالي: ${formatNumber(order.total)} د.ع\n`,
  };
}

/**
 * إشعار المالك بالطلب الجديد بالبريد (إن ضُبط SMTP_HOST وNOTIFY_EMAIL). تعذر الإرسال لا يُفشل الطلب.
 * رسائل الزبائن على واتساب يرسلها الموظف بنفسه من روابط wa.me في لوحة الإدارة.
 */
@Injectable()
export class NotificationsService implements OnApplicationBootstrap {
  private readonly log = new Logger('Notifications');
  private transporter: Transporter | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (env.SMTP_HOST) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
        ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } } : {}),
        connectionTimeout: 10_000,
        socketTimeout: 20_000,
      });
    }
  }

  /** Says at start-up, in the log, when order e-mails cannot work (without delaying the start). */
  onApplicationBootstrap(): void {
    const { SMTP_HOST: host, SMTP_PORT: port, NOTIFY_EMAIL: to } = this.env;
    if (!this.transporter) {
      if (to) this.log.warn('NOTIFY_EMAIL is set but SMTP_HOST is not: no order e-mails will be sent.');
      return;
    }
    if (!to) this.log.warn('SMTP_HOST is set but NOTIFY_EMAIL is not: no order e-mails will be sent.');
    this.transporter.verify().then(
      () => this.log.log(`Mail server ${host}:${port} is reachable.`),
      (err: unknown) =>
        this.log.warn({ err }, `Mail server ${host}:${port} cannot be used, so order e-mails will not arrive.${smtpHint(err, port)}`),
    );
  }

  async orderPlaced(order: Order): Promise<void> {
    if (!this.transporter || !this.env.NOTIFY_EMAIL) return;
    const siteHost = this.env.SITE_URL ? new URL(this.env.SITE_URL).hostname : 'localhost';
    try {
      await this.transporter.sendMail({
        from: this.env.MAIL_FROM ?? `IRIS Store <no-reply@${siteHost}>`,
        to: this.env.NOTIFY_EMAIL,
        ...orderEmail(order),
      });
    } catch (err) {
      this.log.error({ err, orderId: order.id }, `Order notification email failed.${smtpHint(err, this.env.SMTP_PORT)}`);
    }
  }
}

@Global()
@Module({ providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
