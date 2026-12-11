import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { errorResponse } from "@/lib/api";
import { ensureSeeded, DEMO_USERS } from "@/lib/seed";
import { Settings, User } from "@/models";

/**
 * Public: demo logins for the sign-in page. Creates the demo business on an
 * empty database. An account is listed only while it is active and still has
 * its original demo password, so changed passwords are never shown.
 */
export async function GET() {
  try {
    await ensureSeeded();
    const settings = await Settings.findById("app").select("showDemoLogins").lean<{ showDemoLogins?: boolean }>();
    if (settings?.showDemoLogins === false) return NextResponse.json({ users: [] });
    const found = await User.find({ email: { $in: DEMO_USERS.map((u) => u.email) }, active: true }).select("+passwordHash email").lean<{ email: string; passwordHash: string }[]>();
    const byEmail = new Map(found.map((u) => [u.email, u.passwordHash]));
    const checks = await Promise.all(DEMO_USERS.map(async (u) => {
      const h = byEmail.get(u.email);
      return h && (await bcrypt.compare(u.password, h)) ? { role: u.role, label: u.label, email: u.email, password: u.password } : null;
    }));
    return NextResponse.json({ users: checks.filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}
