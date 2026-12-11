import bcrypt from "bcryptjs";
import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { User } from "@/models";

export const GET = route(async () => {
  const users = await User.find().sort({ createdAt: 1 }).populate("locations", "name code").lean();
  return { users };
}, { perm: "users.manage" });

const schema = z.object({
  name: z.string().min(2), email: z.string().email(), phone: z.string().optional(),
  role: z.enum(["admin", "manager", "accountant", "operator"]),
  password: z.string().min(8, "Password must be at least 8 characters"),
  locations: z.array(z.string()).default([]),
});

export const POST = route(async ({ req }) => {
  const d = schema.parse(await body(req));
  if (d.role === "operator" && !d.locations.length) throw bad("Assign at least one store to a billing operator");
  const u = await User.create({ ...d, email: d.email.toLowerCase(), passwordHash: await bcrypt.hash(d.password, 10) });
  return { user: { _id: u._id, name: u.name } };
}, { perm: "users.manage" });
