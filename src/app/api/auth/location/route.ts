import { NextResponse } from "next/server";
import { route, body, assertLocation } from "@/lib/api";
import { LOCATION_COOKIE } from "@/lib/session";

export const POST = route(async ({ req, user }) => {
  const { location } = await body<{ location: string }>(req);
  assertLocation(user, location);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LOCATION_COOKIE, location, { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
});
