import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Mail service abstraction.
 * Sends via SMTP (nodemailer) when MAIL_HOST is configured; otherwise
 * logs outbound mail so the app works without email credentials.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('app.mail.host');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.config.get<number>('app.mail.port') ?? 587,
        secure: (this.config.get<number>('app.mail.port') ?? 587) === 465,
        auth: this.config.get<string>('app.mail.user')
          ? {
              user: this.config.get<string>('app.mail.user'),
              pass: this.config.get<string>('app.mail.pass'),
            }
          : undefined,
      });
    }
  }

  get enabled(): boolean {
    return this.transporter !== null;
  }

  async send(message: MailMessage): Promise<{ sent: boolean }> {
    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.config.get<string>('app.mail.from') ?? 'no-reply@localhost',
        ...message,
      });
      this.logger.log(`Mail sent to ${message.to}: ${message.subject}`);
      return { sent: true };
    }
    this.logger.log(`[mail:disabled] To ${message.to} — ${message.subject}\n${message.text}`);
    return { sent: false };
  }

  async sendPasswordReset(email: string, token: string, name?: string) {
    const resetUrl = `${process.env.PUBLIC_APP_URL ?? 'http://localhost:3000'}/reset-password?token=${token}`;
    this.logger.log(`Password reset requested for ${email}`);
    return this.send({
      to: email,
      subject: 'Reset your password',
      text: `Hi${name ? ` ${name}` : ''},\n\nReset your password here: ${resetUrl}\n\nIf you did not request this, ignore this email.`,
    });
  }

  async sendInquiryConfirmation(input: {
    name: string;
    email: string;
    referenceNumber: string;
    subject?: string | null;
  }) {
    return this.send({
      to: input.email,
      subject: `We received your message — ${input.referenceNumber}`,
      text: [
        `Hi ${input.name},`,
        '',
        `Thank you for contacting us. Your message has been received and our team will get back to you within one business day.`,
        '',
        `Reference: ${input.referenceNumber}`,
        input.subject ? `Subject: ${input.subject}` : '',
        '',
        '— COBEL TECH SOLUTIONS',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  async sendQuoteConfirmation(input: {
    name: string;
    email: string;
    referenceNumber: string;
    projectTitle: string;
  }) {
    return this.send({
      to: input.email,
      subject: `Quote request received — ${input.referenceNumber}`,
      text: [
        `Hi ${input.name},`,
        '',
        `Thank you for your project enquiry ("${input.projectTitle}"). Our team will review the details and send you a tailored proposal shortly.`,
        '',
        `Reference: ${input.referenceNumber}`,
        '',
        '— COBEL TECH SOLUTIONS',
      ].join('\n'),
    });
  }

  async sendAdminAlert(to: string, subject: string, text: string) {
    return this.send({ to, subject, text });
  }
}
