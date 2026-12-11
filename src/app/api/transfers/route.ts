import { Types } from "mongoose";
import { route, body, bad, forbidden, allowedLocations } from "@/lib/api";
import { Transfer, Location } from "@/models";
import { nextDocNumber } from "@/lib/counters";
import { loadVariants, variantLabel, mapToObj } from "@/lib/catalog";
import { can } from "@/lib/constants";
import { moveStock } from "@/lib/transfers";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const f: Record<string, unknown> = {};
  const allowed = allowedLocations(user);
  if (allowed) { const ids = allowed.map((a) => new Types.ObjectId(a)); f.$or = [{ from: { $in: ids } }, { to: { $in: ids } }]; }
  if (sp.get("status")) f.status = sp.get("status");
  const transfers = await Transfer.find(f).populate("from", "name type").populate("to", "name type").sort({ createdAt: -1 }).limit(300).lean();
  return { transfers };
}, { perm: ["transfers.request", "transfers.approve"] });

export const POST = route(async ({ req, user }) => {
  const d = await body<{ from: string; to: string; items: { variant: string; qty: number }[]; notes?: string }>(req);
  if (!d.from || !d.to || d.from === d.to) throw bad("Choose different source and destination locations");
  const [from, to] = await Promise.all([Location.findById(d.from).lean(), Location.findById(d.to).lean()]);
  if (!from || !to) throw bad("Invalid location");
  const allowed = allowedLocations(user);
  if (allowed && !allowed.includes(d.to)) throw forbidden("You can only request items into your own store");
  if (allowed && from.type !== "godown" && !allowed.includes(d.from)) throw forbidden("Operators can request articles from the godown only");
  if (!d.items?.length) throw bad("Add items to transfer");
  const info = await loadVariants(d.items.map((i) => i.variant));
  const items = d.items.map((i) => {
    const x = info.get(String(i.variant));
    if (!x) throw bad("Unknown item");
    const qty = Number(i.qty);
    if (!(qty > 0) || !Number.isInteger(qty)) throw bad(`Invalid quantity for ${x.product.name}`);
    return { product: x.product._id, variant: x.variant._id, barcode: x.variant.barcode, name: variantLabel(x.product, x.variant), attrs: mapToObj(x.variant.attrs), qty };
  });
  const number = await nextDocNumber("TRF");
  const autoApprove = can(user.role, "transfers.approve");
  const _id = new Types.ObjectId();
  if (autoApprove) await moveStock(_id, number, d.from, d.to, items, user.id);
  const t = await Transfer.create({
    _id, number, from: d.from, to: d.to, items, notes: d.notes, status: autoApprove ? "approved" : "pending",
    requestedBy: user.id, requestedByName: user.name,
    ...(autoApprove ? { decidedBy: user.id, decidedByName: user.name, decidedAt: new Date(), decisionNote: "Created by manager" } : {}),
  });
  return { transfer: { _id: t._id, number, status: t.status } };
}, { perm: ["transfers.request", "transfers.approve"] });

