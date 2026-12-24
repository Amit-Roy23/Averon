import { route, body, escapeRegex } from "@/lib/api";
import { normalizeCustomer } from "@/lib/validators";
import { Customer } from "@/models";

export const GET = route(async ({ req }) => {
  const q = req.nextUrl.searchParams.get("q");
  const phone = req.nextUrl.searchParams.get("phone");
  if (phone) return { customer: await Customer.findOne({ phone: phone.replace(/\D/g, "").slice(-10) }).lean() };
  const f = q ? { $or: [{ name: new RegExp(escapeRegex(q), "i") }, { phone: new RegExp(escapeRegex(q)) }, { businessName: new RegExp(escapeRegex(q), "i") }, { gstin: new RegExp(escapeRegex(q), "i") }] } : {};
  return { customers: await Customer.find(f).sort({ updatedAt: -1 }).limit(q ? 30 : 300).lean() };
}, { perm: ["customers.manage", "pos", "sales.view"] });


export const POST = route(async ({ req, user }) => {
  const d = normalizeCustomer(await body(req));
  if (user.role !== "admin") delete (d as Record<string, unknown>).discountPct; // customer discount: admin only (others use an approved discount scheme)
  return { customer: await Customer.create(d) };
}, { perm: ["customers.manage", "pos"] });
