import bcrypt from "bcryptjs";
import { route, body, bad, notFound } from "@/lib/api";
import { User } from "@/models";

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const d = await body<Record<string, unknown>>(req);
  const u = await User.findById(params.id);
  if (!u) throw notFound();
  const isSelf = String(u._id) === user.id;
  if (isSelf && (d.role && d.role !== "admin" || d.active === false)) throw bad("You cannot remove your own admin access");
  for (const k of ["name", "email", "phone", "role", "locations", "active"] as const) if (d[k] !== undefined) (u as unknown as Record<string, unknown>)[k] = d[k];
  if (u.role === "operator" && !u.locations?.length) throw bad("Assign at least one store to a billing operator");
  if (d.password) {
    if (String(d.password).length < 8) throw bad("Password must be at least 8 characters");
    u.passwordHash = await bcrypt.hash(String(d.password), 10);
  }
  // any change to access invalidates existing sessions of that user
  if (!isSelf && (d.password || d.role || d.locations || d.active === false)) u.tokenVersion = (u.tokenVersion || 0) + 1;
  await u.save();
  return { ok: true };
}, { perm: "users.manage" });
