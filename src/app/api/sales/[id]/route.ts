import { route, body, bad, notFound, forbidden, assertLocation } from "@/lib/api";
import { Sale, CreditNote, AuditLog } from "@/models";
import { buildSale, restoreCreditNote, type SaleInput } from "@/lib/sales";
import { applyStock } from "@/lib/stock";

export const GET = route<{ id: string }>(async ({ params, user }) => {
  const sale = await Sale.findById(params.id).populate("location").lean();
  if (!sale) throw notFound("Invoice not found");
  assertLocation(user, String((sale.location as { _id: unknown })._id));
  const creditNotes = await CreditNote.find({ sale: sale._id }).select("number amount balance status createdAt").lean();
  return { sale, creditNotes };
}, { perm: "sales.view" });

/** Admin only: edit a finalized invoice. Stock is re-balanced; credit note & promo stay as originally applied. */
export const PUT = route<{ id: string }>(async ({ req, params, user }) => {
  if (user.role !== "admin") throw forbidden("Only the administrator can edit finalized invoices");
  const d = await body<SaleInput & { reason?: string }>(req);
  const sale = await Sale.findById(params.id);
  if (!sale) throw notFound();
  if (sale.status !== "completed") throw bad("Cancelled invoices cannot be edited");
  if (sale.items.some((i) => (i.returnedQty || 0) > 0)) throw bad("Items of this invoice were returned. It can no longer be edited.");
  d.location = String(sale.location);
  const cn = sale.creditNoteApplied?.amount ? sale.creditNoteApplied : null;
  const b = await buildSale({ ...d, creditNote: null, payments: [...(d.payments || []).filter((p) => p.mode !== "credit_note"), ...(cn ? [{ mode: "credit_note_kept", amount: cn.amount || 0 }] : [])] },
    user, { keepPromo: sale.promo?.code ? { code: sale.promo.code, type: sale.promo.type || "percent", value: sale.promo.value || 0 } : null, offersAt: sale.get("createdAt") as Date });
  const payments = b.payments.map((p) => p.mode === "credit_note_kept" ? { mode: "credit_note", amount: p.amount, reference: cn?.number } : p);
  if (cn && (cn.amount || 0) > b.totals.grandTotal) throw bad("New total is less than the credit note applied on this invoice");
  await applyStock([
    ...sale.items.map((i) => ({ location: sale.location, product: i.product!, variant: i.variant!, change: i.qty || 0, kind: "sale_edit", name: i.name ?? undefined })),
    ...b.lines.map((l) => ({ location: sale.location, product: l.product, variant: l.variant, change: -l.qty, kind: "sale_edit", name: l.name })),
  ].map((m) => ({ ...m, refType: "Sale", ref: sale._id, refNo: sale.number, user: user.id })));
  const c = b.customer;
  sale.set({
    saleType: d.saleType, customer: c?._id,
    customerSnapshot: c ? { name: c.name, phone: c.phone, email: c.email, gstin: c.gstin, businessName: c.businessName, address: c.address, stateCode: c.stateCode } : { name: "Walk-in Customer" },
    placeOfSupply: b.placeOfSupply, interState: b.interState, items: b.lines, salesperson: b.salesperson, salespersonName: b.salespersonName,
    customerDiscountPct: c?.discountPct || 0, totals: b.totals, payments, changeReturned: b.change, notes: d.notes, offers: b.offers,
  });
  sale.history.push({ at: new Date(), user: user.id as never, userName: user.name, action: "edited", note: d.reason });
  await sale.save();
  await AuditLog.create({ user: user.id, userName: user.name, action: "sale.edit", entity: "Sale", entityId: sale._id, details: { number: sale.number, reason: d.reason } });
  return { ok: true };
});

/** Admin only: cancel (void) an invoice. Stock is returned and any credit note used is restored. */
export const DELETE = route<{ id: string }>(async ({ req, params, user }) => {
  if (user.role !== "admin") throw forbidden("Only the administrator can delete finalized invoices");
  const reason = req.nextUrl.searchParams.get("reason") || "";
  const sale = await Sale.findById(params.id);
  if (!sale) throw notFound();
  if (sale.status === "cancelled") throw bad("Already cancelled");
  if (sale.items.some((i) => (i.returnedQty || 0) > 0)) throw bad("Items of this invoice were returned against a credit note. Cancel the credit note first.");
  await applyStock(sale.items.map((i) => ({ location: sale.location, product: i.product!, variant: i.variant!, change: i.qty || 0, kind: "sale_cancel",
    name: i.name ?? undefined, refType: "Sale", ref: sale._id, refNo: sale.number, note: reason, user: user.id })), { allowNegative: true });
  if (sale.creditNoteApplied?.creditNote) await restoreCreditNote(String(sale.creditNoteApplied.creditNote), sale._id, sale.creditNoteApplied.amount || 0);
  sale.status = "cancelled";
  sale.history.push({ at: new Date(), user: user.id as never, userName: user.name, action: "cancelled", note: reason });
  await sale.save();
  await AuditLog.create({ user: user.id, userName: user.name, action: "sale.cancel", entity: "Sale", entityId: sale._id, details: { number: sale.number, reason } });
  return { ok: true };
});
