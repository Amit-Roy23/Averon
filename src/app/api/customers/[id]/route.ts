import { route, body, notFound } from "@/lib/api";
import { Customer, Sale, CreditNote } from "@/models";
import { normalizeCustomer } from "@/lib/validators";

export const GET = route<{ id: string }>(async ({ params }) => {
  const customer = await Customer.findById(params.id).lean();
  if (!customer) throw notFound();
  const sales = await Sale.find({ customer: params.id }).select("number createdAt totals.grandTotal status location").sort({ createdAt: -1 }).limit(50).lean();
  const creditNotes = await CreditNote.find({ customer: params.id }).select("number amount balance status createdAt validTill").sort({ createdAt: -1 }).lean();
  return { customer, sales, creditNotes };
}, { perm: ["customers.manage", "sales.view"] });

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const d = normalizeCustomer(await body(req)) as Record<string, unknown>;
  delete d._id;
  if (user.role !== "admin") delete d.discountPct; // admin only
  const c = await Customer.findByIdAndUpdate(params.id, d, { new: true });
  if (!c) throw notFound();
  return { customer: c };
}, { perm: "customers.manage" });
