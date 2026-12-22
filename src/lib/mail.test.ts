import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";

import { isMailConfigured, sendMail, smtpOptions } from "./mail";

const env = { SMTP_HOST: "smtp.exemple.test", SMTP_PORT: "465", SMTP_USER: "u", SMTP_PASSWORD: "p", SMTP_FROM: "Mybasketzone <rapports@exemple.test>" };

describe("mail", () => {
  it("configuré seulement avec hôte, identifiants et expéditeur", () => {
    expect(isMailConfigured(env)).toBe(true);
    expect(isMailConfigured({ ...env, SMTP_PASSWORD: "" })).toBe(false);
    expect(isMailConfigured({})).toBe(false);
  });
  it("port 465 en TLS direct, sinon STARTTLS (587 par défaut)", () => {
    expect(smtpOptions(env)).toMatchObject({ port: 465, secure: true });
    expect(smtpOptions({ ...env, SMTP_PORT: "2525" })).toMatchObject({ port: 2525, secure: false });
    expect(smtpOptions({ ...env, SMTP_PORT: undefined })).toMatchObject({ port: 587, secure: false });
  });
  it("refuse sans configuration ni destinataire, n'expose pas d'erreur technique", async () => {
    const msg = { to: ["a@b.test"], subject: "s", text: "t", html: "<p>t</p>" };
    expect(await sendMail(msg, undefined, {})).toEqual({ ok: false, message: expect.stringContaining("SMTP") });
    expect(await sendMail({ ...msg, to: [] }, nodemailer.createTransport({ jsonTransport: true }), env)).toEqual({ ok: false, message: "Aucun destinataire." });
  });
  it("envoie via le transport fourni, avec l'expéditeur de SMTP_FROM", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    let sent: { from?: { address?: string }; to?: { address?: string }[]; subject?: string } = {};
    const original = transport.sendMail.bind(transport);
    transport.sendMail = (async (m: Parameters<typeof original>[0]) => {
      const info = await original(m);
      sent = JSON.parse(String((info as { message: string }).message));
      return info;
    }) as typeof transport.sendMail;
    const r = await sendMail({ to: ["a@b.test", "c@d.test"], subject: "Objet", text: "t", html: "<p>t</p>" }, transport, env);
    expect(r).toEqual({ ok: true });
    expect(sent.subject).toBe("Objet");
    expect(sent.from?.address).toBe("rapports@exemple.test");
    expect(sent.to).toHaveLength(2);
  });
  it("renvoie l'échec du transport sans lever d'exception", async () => {
    const failing = nodemailer.createTransport({ jsonTransport: true });
    failing.sendMail = (async () => { throw new Error("connexion refusée"); }) as typeof failing.sendMail;
    expect(await sendMail({ to: ["a@b.test"], subject: "s", text: "t", html: "h" }, failing, env)).toEqual({ ok: false, message: "connexion refusée" });
  });
});
