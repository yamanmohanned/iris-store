import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type { Json } from '../common/fail.js';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** Owner e-mail for each new order (PHP `iris_notify_owner`). Needs IRIS_NOTIFY_EMAIL + IRIS_SMTP_URL; silently off otherwise. */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger('Mail');
  /** Replaceable in tests. */
  transportFactory: (url: string) => { sendMail(msg: Json): Promise<unknown> } = (url) => nodemailer.createTransport(url);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  enabled(): boolean {
    return Boolean(this.config.notifyEmail && this.config.smtp);
  }

  static text(order: Json): string {
    const d = order.delivery;
    const lines = (order.lines as Json[]).map((l) => `- ${l.name} × ${l.qty} = ${fmt(l.price * l.qty)} د.ع`);
    return (
      `طلب جديد #${order.id}\n\n` +
      `الزبون: ${order.customer.name}\nالهاتف: ${order.customer.phone}\n` +
      `العنوان: ${d.governorate} - ${d.district} - ${d.neighborhood} (${d.landmark})\n\n` +
      `${lines.join('\n')}\n\nالإجمالي: ${fmt(order.total)} د.ع\n`
    );
  }

  /** Never throws: a mail failure must not fail the customer's order. */
  async newOrder(order: Json, hostHeader = ''): Promise<void> {
    if (!this.enabled()) return;
    try {
      const siteHost = this.config.siteUrl ? new URL(this.config.siteUrl).hostname : '';
      const host = siteHost || hostHeader.replace(/[^A-Za-z0-9.-]/g, '') || 'localhost';
      const transport = this.transportFactory(this.config.smtp!.url);
      await transport.sendMail({
        from: this.config.smtp!.from ?? `IRIS Store <no-reply@${host}>`,
        to: this.config.notifyEmail,
        subject: `طلب جديد #${order.id} — آيريس`,
        text: NotificationsService.text(order),
      });
    } catch (e) {
      this.log.warn(`order e-mail not sent: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
