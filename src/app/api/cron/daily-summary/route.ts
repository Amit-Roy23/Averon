import { NextResponse, type NextRequest } from "next/server";
import { dbConnect } from "@/lib/db";
import { errorResponse } from "@/lib/api";
import { buildSummary, lowStock, summaryEmailHtml } from "@/lib/reports";
import { dayRange, ymd, fmtDate } from "@/lib/format";
import { sendMail } from "@/lib/mailer";
import { getSettings } from "@/lib/settings";
import { Settings, User } from "@/models";

/** Called daily by Vercel Cron (see vercel.json) – emails the whole business summary to the admin. */
export async function GET(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    await dbConnect();
    const date = req.nextUrl.searchParams.get("date") || ymd();
    const s = await getSettings();
    if (s.lastDailySummary === date && !req.nextUrl.searchParams.get("force")) return NextResponse.json({ ok: true, skipped: "already sent" });
    const { start, end } = dayRange(date);
    const summary = await buildSummary({ start, end, locations: null });
    const admins = await User.find({ role: "admin", active: true }).select("email").lean();
    const to = [...new Set([...(s.reportEmails || []), ...admins.map((a) => a.email)])].filter(Boolean) as string[];
    await sendMail(to, `Daily Sales Summary – ${fmtDate(start)}`, summaryEmailHtml("Daily Business Summary", `All stores · ${fmtDate(start)}`, summary, await lowStock(null, 20)));
    await Settings.updateOne({ _id: "app" }, { $set: { lastDailySummary: date } });
    return NextResponse.json({ ok: true, to });
  } catch (e) { return errorResponse(e); }
}
