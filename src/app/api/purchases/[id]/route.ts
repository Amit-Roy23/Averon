import { route, body, bad, notFound, assertLocation } from "@/lib/api";
import { Purchase } from "@/models";
import { buildPurchaseItems, updatePricing, type PurchaseLineIn } from "@/lib/validators";
import { applyStock } from "@/lib/stock";
import { deleteFile } from "@/lib/gridfs";
import { round2 } from "@/lib/format";
import { can } from "@/lib/constants";

export const GET = route<{ id: string }>(async ({ params, user }) => {
  const p = await Purchase.findById(params.id).populate("supplier").populate("location", "name code type").populate("createdBy", "name").populate("payments.user", "name").lean();
  if (!p) throw notFound();
  assertLocation(user, String((p.location as { _id: unknown })._id));
  return { purchase: p };
}, { perm: "purchases.view" });

export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  const d = await body<{ supplierInvoiceNo?: string; invoiceDate?: string; dueDate?: string; notes?: string; attachment?: { fileId: string } | null;
    items?: PurchaseLineIn[]; otherCharges?: number; supplier?: string }>(req);
  const p = await Purchase.findById(params.id);
  if (!p) throw notFound();
  assertLocation(user, String(p.location));
  if (d.supplierInvoiceNo !== undefined) p.supplierInvoiceNo = d.supplierInvoiceNo;
  if (d.invoiceDate) p.invoiceDate = new Date(d.invoiceDate);
  if (d.dueDate !== undefined) p.dueDate = d.dueDate ? new Date(d.dueDate) : undefined;
  if (d.notes !== undefined) p.notes = d.notes;
  if (d.supplier) p.supplier = d.supplier as never;
  if (d.attachment !== undefined) {
    if (p.attachment?.fileId && String(p.attachment.fileId) !== String(d.attachment?.fileId)) await deleteFile(String(p.attachment.fileId));
    p.attachment = (d.attachment || undefined) as never;
  }
  if (d.items) {
    if (user.role !== "admin" && user.role !== "manager") throw bad("Only admin or manager can change purchase items");
    const items = await buildPurchaseItems(d.items);
    // stock difference: remove old quantities, add new ones (fails if old stock already sold)
    const moves = [
      ...p.items.map((i) => ({ location: p.location, product: i.product!, variant: i.variant!, change: -(i.qty || 0), kind: "purchase_edit", name: i.name ?? undefined })),
      ...items.map((i) => ({ location: p.location, product: i.product, variant: i.variant, change: i.qty, kind: "purchase_edit", name: i.name })),
    ].map((m) => ({ ...m, refType: "Purchase", ref: p._id, refNo: p.number, user: user.id }));
    await applyStock(moves);
    await updatePricing(items, { allowDiscount: user.role === "admin" });
    p.items = items.map(({ _pricing, ...i }) => i) as never; // eslint-disable-line @typescript-eslint/no-unused-vars
    p.taxable = round2(items.reduce((s, i) => s + i.taxable, 0));
    p.tax = round2(items.reduce((s, i) => s + i.tax, 0));
  }
  if (d.otherCharges !== undefined) p.otherCharges = round2(Number(d.otherCharges) || 0);
  p.total = round2((p.taxable || 0) + (p.tax || 0) + (p.otherCharges || 0));
  p.paymentStatus = (p.paidAmount || 0) >= p.total ? "paid" : (p.paidAmount || 0) > 0 ? "partial" : "unpaid";
  await p.save();
  return { ok: true };
}, { perm: "purchases.manage" });

export const DELETE = route<{ id: string }>(async ({ params, user }) => {
  if (!can(user.role, "settings.manage")) throw bad("Only the administrator can delete purchases");
  const p = await Purchase.findById(params.id);
  if (!p) throw notFound();
  await applyStock(p.items.map((i) => ({ location: p.location, product: i.product!, variant: i.variant!, change: -(i.qty || 0), kind: "purchase_edit",
    name: i.name ?? undefined, refType: "Purchase", ref: p._id, refNo: p.number, note: "Purchase deleted", user: user.id })));
  if (p.attachment?.fileId) await deleteFile(String(p.attachment.fileId));
  await p.deleteOne();
  return { ok: true };
}, { perm: "purchases.manage" });
