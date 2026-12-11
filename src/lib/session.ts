// Edge-safe JWT helpers (used by proxy.ts and server code)
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./constants";

export const SESSION_COOKIE = "averon_session";
export const LOCATION_COOKIE = "averon_loc";

export type SessionPayload = { sub: string; role: Role; name: string; locs: string[]; tv: number };

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not configured");
  return new TextEncoder().encode(s);
}

export async function signSession(p: SessionPayload, maxAgeSec = 60 * 60 * 12) {
  return new SignJWT({ ...p }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${maxAgeSec}s`).sign(secret());
}

export async function verifySession(token?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function signToken(data: Record<string, unknown>, maxAgeSec: number) {
  return new SignJWT(data).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${maxAgeSec}s`).sign(secret());
}
export async function verifyToken<T>(token: string): Promise<T | null> {
  try { return (await jwtVerify(token, secret())).payload as T; } catch { return null; }
}
