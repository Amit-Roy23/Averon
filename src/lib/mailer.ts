import nodemailer from "nodemailer";
import { getSettings } from "./settings";

export async function smtpConfig() {
  const s = await getSettings();
  const m = s.smtp || {};
  const host = m.host || process.env.SMTP_HOST;
  if (!host) return null;
  const port = Number(m.port || process.env.SMTP_PORT || 587);
  return {
    host, port, secure: m.secure ?? port === 465,
    user: m.user || process.env.SMTP_USER, pass: m.pass || process.env.SMTP_PASS,
    from: m.from || process.env.SMTP_FROM || m.user || process.env.SMTP_USER,
  };
}

export async function sendMail(to: string[], subject: string, html: string) {
  const c = await smtpConfig();
  if (!c) throw new Error("Email (SMTP) is not configured. Set it in Settings → Email.");
  if (!to.length) throw new Error("No report recipient e-mail configured. Add one in Settings → Business.");
  const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: c.user ? { user: c.user, pass: c.pass } : undefined });
  await t.sendMail({ from: c.from, to: to.join(","), subject, html });
}
