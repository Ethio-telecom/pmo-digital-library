import nodemailer from "nodemailer"
import { env } from "../env.js"

/** Injection token for the outbound mail port. */
export const MAIL = Symbol("MAIL")

export type MailMessage = {
  to: string
  subject: string
  text: string
  html?: string
}

export type MailSendResult = { ok: true } | { ok: false; error: string }

/**
 * Outbound email boundary. Adapters: noop (soft-fail), in-memory (tests),
 * and SMTP (Mailhog/dev or production). Missing provider must never break
 * in-app notification creation.
 */
export interface MailPort {
  send(message: MailMessage): Promise<MailSendResult>
}

/** Soft-fail adapter when email is not configured (CAP-17). */
export class NoopMail implements MailPort {
  async send(_message: MailMessage): Promise<MailSendResult> {
    return { ok: false, error: "Email provider not configured" }
  }
}

/** Records outbound mail for hermetic tests. */
export class MemoryMail implements MailPort {
  readonly sent: MailMessage[] = []

  async send(message: MailMessage): Promise<MailSendResult> {
    this.sent.push(message)
    return { ok: true }
  }
}

/** SMTP adapter via nodemailer (Mailhog in dev; real SMTP in prod). */
export class SmtpMail implements MailPort {
  private readonly transporter: nodemailer.Transporter

  constructor(
    private readonly from: string,
    options: {
      host: string
      port: number
      secure: boolean
      user?: string
      pass?: string
    }
  ) {
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      auth:
        options.user && options.pass
          ? { user: options.user, pass: options.pass }
          : undefined,
    })
  }

  async send(message: MailMessage): Promise<MailSendResult> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      })
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "SMTP send failed",
      }
    }
  }
}

/** Builds the mail adapter selected by `MAIL_DRIVER`. */
export function createMail(): MailPort {
  if (env.MAIL_DRIVER === "memory") {
    return new MemoryMail()
  }
  if (env.MAIL_DRIVER === "smtp") {
    if (!env.SMTP_HOST) {
      return new NoopMail()
    }
    return new SmtpMail(env.SMTP_FROM, {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    })
  }
  return new NoopMail()
}
