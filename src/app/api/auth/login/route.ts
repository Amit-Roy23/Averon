import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { ensureSeeded } from "@/lib/seed";
import { errorResponse, HttpError } from "@/lib/api";
import { User } from "@/models";
import { signSession, SESSION_COOKIE, LOCATION_COOKIE } from "@/lib/session";
import type { Role } from "@/lib/constants";

const attempts = new Map<string, { n: number; at: number }>();

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded(); // first visit on an empty database creates the demo business
    const { email, password } = await req.json();
    const key = String(email || "").toLowerCase();
    const a = attempts.get(key);
    if (a && a.n >= 8 && Date.now() - a.at < 10 * 60 * 1000) throw new HttpError(429, "Too many attempts. Please try again in a few minutes.");
    const user = await User.findOne({ email: key }).select("+passwordHash");
    if (!user || !user.active || !(await bcrypt.compare(String(password || ""), user.passwordHash))) {
      attempts.set(key, { n: (a?.n || 0) + 1, at: Date.now() });
      throw new HttpError(401, "Invalid email or password");
    }
    attempts.delete(key);
    user.lastLoginAt = new Date();
    await user.save();
    const locs = (user.locations || []).map(String);
    const token = await signSession({ sub: String(user._id), role: user.role as Role, name: user.name, locs, tv: user.tokenVersion || 0 });
    const res = NextResponse.json({ ok: true, role: user.role });
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
    if (user.role === "operator" && locs[0]) res.cookies.set(LOCATION_COOKIE, locs[0], { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    return res;
  } catch (e) { return errorResponse(e); }
}
