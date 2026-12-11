import { getSettings } from "./settings";
import { bad } from "./api";

export function waPhone(phone: string) {
  const d = (phone || "").replace(/\D/g, "");
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return d;
}

async function cfg() {
  const s = await getSettings();
  const w = s.whatsapp || {};
  if (!w.enabled || !w.phoneNumberId || !w.accessToken) return null;
  return { base: `https://graph.facebook.com/${w.apiVersion || "v21.0"}/${w.phoneNumberId}`, token: w.accessToken as string, w };
}

export async function whatsappConfigured() { return !!(await cfg()); }

async function graph(url: string, token: string, init: RequestInit) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw bad(`WhatsApp API error: ${data?.error?.message || res.statusText}`);
  return data;
}

/** Upload a PDF and send it as a document (uses approved template when configured). */
export async function sendWhatsAppDocument(opts: { to: string; pdf: Blob; filename: string; caption: string; bodyParams?: string[] }) {
  const c = await cfg();
  if (!c) throw bad("WhatsApp Business API is not configured. Ask the administrator to set it up in Settings → WhatsApp.");
  const fd = new FormData();
  fd.append("messaging_product", "whatsapp");
  fd.append("type", "application/pdf");
  fd.append("file", opts.pdf, opts.filename);
  const media = await graph(`${c.base}/media`, c.token, { method: "POST", body: fd });
  const to = waPhone(opts.to);
  const message = c.w.invoiceTemplate
    ? {
        messaging_product: "whatsapp", to, type: "template",
        template: {
          name: c.w.invoiceTemplate, language: { code: c.w.templateLanguage || "en" },
          components: [
            { type: "header", parameters: [{ type: "document", document: { id: media.id, filename: opts.filename } }] },
            ...(opts.bodyParams?.length ? [{ type: "body", parameters: opts.bodyParams.map((t) => ({ type: "text", text: t })) }] : []),
          ],
        },
      }
    : { messaging_product: "whatsapp", to, type: "document", document: { id: media.id, filename: opts.filename, caption: opts.caption } };
  return graph(`${c.base}/messages`, c.token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message) });
}

export async function sendWhatsAppOtp(toPhone: string, code: string, context: string) {
  const c = await cfg();
  if (!c) return false;
  const to = waPhone(toPhone);
  const message = c.w.otpTemplate
    ? {
        messaging_product: "whatsapp", to, type: "template",
        template: {
          name: c.w.otpTemplate, language: { code: c.w.templateLanguage || "en" },
          components: [
            { type: "body", parameters: [{ type: "text", text: code }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
          ],
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { body: `${code} is your OTP to ${context}. Valid for 10 minutes. Do not share it with anyone.` } };
  await graph(`${c.base}/messages`, c.token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message) });
  return true;
}
