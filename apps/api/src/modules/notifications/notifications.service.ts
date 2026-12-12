import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { formatNumber, type Order } from '@iris/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { ENV, type Env } from '../../config/config.module.js';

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
export class NotificationsService {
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
      this.log.error({ err, orderId: order.id }, 'Order notification email failed');
    }
  }
}

@Global()
@Module({ providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
