import { route, body } from "@/lib/api";
import { Settings } from "@/models";
import { getSettings } from "@/lib/settings";

export const GET = route(async () => {
  const s = await getSettings() as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    settings: {
      ...s,
      whatsapp: { ...(s.whatsapp || {}), accessToken: s.whatsapp?.accessToken ? "••••••••" : "" },
      smtp: { ...(s.smtp || {}), pass: s.smtp?.pass ? "••••••••" : "" },
    },
  };
}, { perm: "settings.manage" });

export const PUT = route(async ({ req }) => {
  const d = await body<Record<string, any>>(req); // eslint-disable-line @typescript-eslint/no-explicit-any
  const cur = await getSettings() as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  delete d._id; delete d.createdAt; delete d.updatedAt;
  if (d.whatsapp) d.whatsapp = { ...(cur.whatsapp || {}), ...d.whatsapp, accessToken: d.whatsapp.accessToken === "••••••••" ? cur.whatsapp?.accessToken : d.whatsapp.accessToken };
  if (d.smtp) d.smtp = { ...(cur.smtp || {}), ...d.smtp, pass: d.smtp.pass === "••••••••" ? cur.smtp?.pass : d.smtp.pass };
  if (typeof d.reportEmails === "string") d.reportEmails = d.reportEmails.split(/[,\s]+/).filter(Boolean);
  await Settings.updateOne({ _id: "app" }, { $set: d });
  return { ok: true };
}, { perm: "settings.manage" });
