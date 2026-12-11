import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { dbConnect } from "./db";
import { SESSION_COOKIE, LOCATION_COOKIE, verifySession } from "./session";
import { can, type Permission, type Role } from "./constants";
import { User, Location } from "@/models";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const bad = (msg: string) => new HttpError(400, msg);
export const notFound = (msg = "Not found") => new HttpError(404, msg);
export const forbidden = (msg = "You do not have permission for this action") => new HttpError(403, msg);

export type AuthUser = { id: string; role: Role; name: string; email: string; locations: string[] };

export async function getAuthUser(): Promise<AuthUser | null> {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  await dbConnect();
  const u = await User.findById(s.sub).lean();
  if (!u || !u.active || (u.tokenVersion ?? 0) !== s.tv) return null;
  return { id: String(u._id), role: u.role as Role, name: u.name, email: u.email, locations: (u.locations || []).map(String) };
}

/** Locations a user may work with. `null` means all locations. */
export function allowedLocations(u: AuthUser): string[] | null {
  return u.role === "operator" ? u.locations : null;
}

export function assertLocation(u: AuthUser, locationId: string | undefined | null) {
  if (!locationId) throw bad("Location is required");
  const allowed = allowedLocations(u);
  if (allowed && !allowed.includes(String(locationId))) throw forbidden("You can only work with your assigned store");
}

/** Location filter for list queries: honours ?location=, the active-location cookie and role scope */
export async function locationFilter(u: AuthUser, requested?: string | null): Promise<string[] | null> {
  const allowed = allowedLocations(u);
  if (requested && requested !== "all") {
    if (allowed && !allowed.includes(requested)) throw forbidden("You can only view your assigned store");
    return [requested];
  }
  return allowed; // null => all
}

/** Current working location (store) for POS-type actions */
export async function activeLocation(u: AuthUser): Promise<string | null> {
  const jar = await cookies();
  const c = jar.get(LOCATION_COOKIE)?.value;
  const allowed = allowedLocations(u);
  if (c && (!allowed || allowed.includes(c))) return c;
  if (allowed?.length) return allowed[0];
  const first = await Location.findOne({ type: "store", active: true }).sort({ createdAt: 1 }).lean();
  return first ? String(first._id) : null;
}

type Ctx<P> = { req: NextRequest; user: AuthUser; params: P };
type Opts = { perm?: Permission | Permission[]; roles?: Role[] };

export function route<P = Record<string, string>>(handler: (c: Ctx<P>) => Promise<unknown>, opts: Opts = {}) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    try {
      await dbConnect();
      const user = await getAuthUser();
      if (!user) return NextResponse.json({ error: "Please sign in again" }, { status: 401 });
      if (opts.roles && !opts.roles.includes(user.role)) throw forbidden();
      if (opts.perm) {
        const perms = Array.isArray(opts.perm) ? opts.perm : [opts.perm];
        if (!perms.some((p) => can(user.role, p))) throw forbidden();
      }
      const params = (ctx?.params ? await ctx.params : {}) as P;
      const out = await handler({ req, user, params });
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  const err = e as { code?: number; keyValue?: Record<string, unknown>; name?: string; message?: string };
  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "value";
    return NextResponse.json({ error: `Duplicate ${field.replace("variants.", "")}: ${JSON.stringify(Object.values(err.keyValue || {})[0])} already exists` }, { status: 409 });
  }
  if (err?.name === "ValidationError" || err?.name === "CastError") return NextResponse.json({ error: err.message }, { status: 400 });
  if (err?.name === "ZodError") {
    const issues = (e as { issues: { path: (string | number)[]; message: string }[] }).issues;
    return NextResponse.json({ error: issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: err?.message || "Something went wrong" }, { status: 500 });
}

export async function body<T = Record<string, unknown>>(req: NextRequest): Promise<T> {
  try { return (await req.json()) as T; } catch { throw bad("Invalid request body"); }
}

export const qp = (req: NextRequest, k: string) => req.nextUrl.searchParams.get(k);
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
