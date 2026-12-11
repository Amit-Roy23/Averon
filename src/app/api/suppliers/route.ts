import { route, body, escapeRegex } from "@/lib/api";
import { Supplier } from "@/models";

export const GET = route(async ({ req }) => {
  const q = req.nextUrl.searchParams.get("q");
  const f = q ? { $or: [{ name: new RegExp(escapeRegex(q), "i") }, { phone: new RegExp(escapeRegex(q)) }, { gstin: new RegExp(escapeRegex(q), "i") }] } : {};
  return { suppliers: await Supplier.find(f).sort({ name: 1 }).limit(500).lean() };
}, { perm: ["purchases.view", "suppliers.manage"] });

export const POST = route(async ({ req }) => ({ supplier: await Supplier.create(await body(req)) }), { perm: "suppliers.manage" });
