import { route, activeLocation, bad } from "@/lib/api";
import { DayClose, Location, User } from "@/models";
import { buildSummary, summaryEmailHtml } from "@/lib/reports";
import { dayRange, ymd, fmtDate } from "@/lib/format";
import { sendMail } from "@/lib/mailer";
import { getSettings } from "@/lib/settings";

/** Status of today's closing for the current operator */
export const GET = route(async ({ user }) => {
  const loc = await activeLocation(user);
  const today = ymd();
  const { start, end } = dayRange(today);
  const closes = await DayClose.find({ user: user.id, date: today }).sort({ createdAt: -1 }).lean();
  return { date: today, location: loc, closes, summary: await buildSummary({ start, end, locations: loc ? [loc] : null, operator: user.id }) };
}, { perm: "dayclose" });

/** "Exit" – close the operator's day and e-mail the summary to admin (not tied to logout). */
export const POST = route(async ({ user }) => {
  const loc = await activeLocation(user);
  if (!loc) throw bad("No store selected");
  const location = await Location.findById(loc).lean();
  const today = ymd();
  const { start, end } = dayRange(today);
  const summary = await buildSummary({ start, end, locations: [loc], operator: user.id });
  const s = await getSettings();
  const admins = await User.find({ role: "admin", active: true }).select("email").lean();
  const to = [...new Set([...(s.reportEmails || []), ...admins.map((a) => a.email)])].filter(Boolean) as string[];
  let emailed = false, emailError: string | undefined;
  try {
    await sendMail(to, `Day Close – ${location?.name} – ${user.name} – ${fmtDate(new Date())}`,
      summaryEmailHtml(`Day Close Report · ${user.name}`, `${location?.name} · ${fmtDate(new Date(), true)}`, summary));
    emailed = true;
  } catch (e) { emailError = (e as Error).message; }
  const rec = await DayClose.create({ date: today, location: loc, user: user.id, userName: user.name, summary, emailed, emailError });
  return { ok: true, emailed, emailError, id: rec._id, summary };
}, { perm: "dayclose" });
