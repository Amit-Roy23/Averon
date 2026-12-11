import { Settings } from "@/models";

export type AppSettings = {
  _id: string; businessName?: string; tagline?: string; ownerName?: string; phone?: string; email?: string; address?: string;
  reportEmails?: string[]; discountMode?: "both" | "either"; allowNegativeStock?: boolean; creditNoteValidityDays?: number; barcodePrefix?: string; showDemoLogins?: boolean;
  whatsapp?: { enabled?: boolean; phoneNumberId?: string; accessToken?: string; apiVersion?: string; invoiceTemplate?: string; templateLanguage?: string; otpTemplate?: string };
  smtp?: { host?: string; port?: number; secure?: boolean; user?: string; pass?: string; from?: string };
  lastDailySummary?: string;
};

export async function getSettings(): Promise<AppSettings> {
  let s = await Settings.findById("app").select("+whatsapp.accessToken").lean();
  if (!s) {
    await Settings.create({ _id: "app" });
    s = await Settings.findById("app").lean();
  }
  return s as unknown as AppSettings;
}
