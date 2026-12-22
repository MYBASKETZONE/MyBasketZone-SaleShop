import nodemailer, { type Transporter } from "nodemailer";

export type MailMessage = { to: string[]; subject: string; text: string; html: string };
export type MailResult = { ok: true } | { ok: false; message: string };

/**
 * Envoi par SMTP (rapports du dimanche, invitations, mot de passe oublié). Les identifiants du compte SMTP restent
 * dans l'environnement, jamais en base : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM.
 */
export type MailEnv = Partial<Record<"SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASSWORD" | "SMTP_FROM", string>>;

export function isMailConfigured(env: MailEnv = process.env as MailEnv): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD && env.SMTP_FROM);
}

/** Port 465 : TLS direct ; sinon STARTTLS (587, 2525…). */
export function smtpOptions(env: MailEnv) {
  const port = Number(env.SMTP_PORT) || 587;
  return { host: env.SMTP_HOST, port, secure: port === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } };
}

/** `transport` sert aux tests (nodemailer « jsonTransport », aucun réseau). */
export async function sendMail(message: MailMessage, transport?: Transporter, env: MailEnv = process.env as MailEnv): Promise<MailResult> {
  if (!transport && !isMailConfigured(env)) return { ok: false, message: "L’envoi d’e-mails n’est pas configuré (variables SMTP_* manquantes)." };
  if (message.to.length === 0) return { ok: false, message: "Aucun destinataire." };
  try {
    const t = transport ?? nodemailer.createTransport(smtpOptions(env));
    await t.sendMail({ from: env.SMTP_FROM, to: message.to, subject: message.subject, text: message.text, html: message.html });
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message.slice(0, 300) : "Échec de l’envoi." };
  }
}
