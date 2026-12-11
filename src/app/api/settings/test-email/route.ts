import { route, bad } from "@/lib/api";
import { sendMail } from "@/lib/mailer";
import { getSettings } from "@/lib/settings";

export const POST = route(async ({ user }) => {
  const s = await getSettings();
  const to = s.reportEmails?.length ? s.reportEmails : [user.email];
  try {
    await sendMail(to, "Averon – test e-mail", `<p>Your e-mail settings are working. Daily summary reports will be sent to: <b>${to.join(", ")}</b></p>`);
  } catch (e) { throw bad((e as Error).message); }
  return { ok: true, to };
}, { perm: "settings.manage" });
