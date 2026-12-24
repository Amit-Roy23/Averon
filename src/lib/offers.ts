import { Types, type Model } from "mongoose";
import { Discount, GiftOffer, Product, Promo } from "@/models";
import { bad, notFound, forbidden } from "./api";
import type { AuthUser } from "./api";
import { round2 } from "./format";
import type { DiscountRule, GiftRule } from "./billing";

/* ---------------- approval ---------------- */
/**
 * Discounts, gift offers and promo codes are set by managers and become active ONLY when
 * the administrator approves them. Anything the admin saves is approved at once; any change
 * by someone else sends it back for approval.
 */
export function approvalFields(user: AuthUser, action: string) {
  const at = new Date();
  if (user.role === "admin") {
    return { status: "approved", approvedBy: user.id, approvedByName: user.name, approvedAt: at, decisionNote: "", $hist: { at, userName: user.name, action: `${action} & approved` } };
  }
  return { status: "pending", approvedBy: undefined, approvedByName: undefined, approvedAt: undefined, decisionNote: "", $hist: { at, userName: user.name, action: `${action} – waiting for admin approval` } };
}

const ids = (xs: unknown) => (Array.isArray(xs) ? xs : []).map(String).filter((x) => Types.ObjectId.isValid(x));
const day = (x: unknown, end = false) => {
  const s = String(x || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return new Date(`${s}T${end ? "23:59:59.999" : "00:00:00.000"}+05:30`);
};

function cleanScope(d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const scope = ["all", "products", "brands", "categories"].includes(d.scope) ? d.scope : "all";
  const out = {
    scope, products: scope === "products" ? ids(d.products) : [], categories: scope === "categories" ? ids(d.categories) : [],
    brands: scope === "brands" ? [...new Set((Array.isArray(d.brands) ? d.brands : String(d.brands || "").split(",")).map((b: string) => String(b).trim()).filter(Boolean))] : [],
  };
  if (scope === "products" && !out.products.length) throw bad("Select at least one item");
  if (scope === "brands" && !out.brands.length) throw bad("Enter at least one brand");
  if (scope === "categories" && !out.categories.length) throw bad("Select at least one category");
  return out;
}
function cleanPeriod(d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const validFrom = day(d.validFrom), validTo = day(d.validTo, true);
  if (!validFrom || !validTo) throw bad("Select the offer period (from and to dates)");
  if (validTo < validFrom) throw bad("The end date is before the start date");
  return { validFrom, validTo };
}

export function cleanDiscount(d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const name = String(d.name || "").trim();
  if (!name) throw bad("Give the discount a name");
  const type = ["percent", "flat", "buy_get"].includes(d.type) ? d.type : null;
  if (!type) throw bad("Choose the discount type");
  const value = round2(Number(d.value) || 0);
  if (type === "percent" && !(value > 0 && value <= 100)) throw bad("Discount % must be between 0 and 100");
  if (type === "flat" && !(value > 0)) throw bad("Enter the discount amount");
  const buyQty = Math.floor(Number(d.buyQty) || 0), getQty = Math.floor(Number(d.getQty) || 0);
  if (type === "buy_get" && !(buyQty >= 1 && getQty >= 1)) throw bad("Enter how many to buy and how many free");
  return {
    name, description: String(d.description || "").trim(), type, value: type === "buy_get" ? 0 : value,
    buyQty: type === "buy_get" ? buyQty : undefined, getQty: type === "buy_get" ? getQty : undefined,
    ...cleanScope(d), customers: ids(d.customers), locations: ids(d.locations), ...cleanPeriod(d),
  };
}

export async function cleanGiftOffer(d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const name = String(d.name || "").trim();
  if (!name) throw bad("Give the gift offer a name");
  const slabs = (Array.isArray(d.slabs) ? d.slabs : []).map((x: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
    minValue: round2(Number(x.minValue) || 0), qty: Math.max(1, Math.floor(Number(x.qty) || 1)), rewards: ids(x.rewards),
  }));
  if (!slabs.length) throw bad("Add at least one slab (bill value → gift)");
  const seen = new Set<number>();
  for (const s of slabs) {
    if (!(s.minValue > 0)) throw bad("Each slab needs a minimum bill value");
    if (seen.has(s.minValue)) throw bad(`Two slabs start at ₹${s.minValue}`);
    seen.add(s.minValue);
    if (!s.rewards.length) throw bad(`Choose the gift item for the ₹${s.minValue} slab`);
  }
  // every reward must be a variant of a product marked as a gift item
  const all = [...new Set(slabs.flatMap((s: { rewards: string[] }) => s.rewards))].map((x) => new Types.ObjectId(x));
  const prods = await Product.find({ "variants._id": { $in: all } }).select("kind name variants._id").lean();
  const okIds = new Set(prods.filter((p) => p.kind === "gift").flatMap((p) => p.variants.map((v) => String(v._id))));
  const bad1 = all.find((v) => !okIds.has(String(v)));
  if (bad1) throw bad("Gifts must be products whose item type is “Gift item” (MRP ₹1)");
  slabs.sort((a: { minValue: number }, b: { minValue: number }) => a.minValue - b.minValue);
  return { name, description: String(d.description || "").trim(), ...cleanScope(d), slabs, locations: ids(d.locations), ...cleanPeriod(d) };
}

/* ---------------- what is live at a store ---------------- */
export async function activeOffers(location: string, at: Date = new Date()) {
  const f: Record<string, unknown> = { status: "approved", validFrom: { $lte: at }, validTo: { $gte: at }, $or: [{ locations: { $size: 0 } }, { locations: new Types.ObjectId(location) }] };
  const [ds, gs] = await Promise.all([Discount.find(f).sort({ createdAt: 1 }).lean(), GiftOffer.find(f).sort({ createdAt: 1 }).lean()]);
  const discounts: DiscountRule[] = ds.map((d) => ({
    _id: String(d._id), name: d.name, type: d.type as DiscountRule["type"], value: d.value || 0, buyQty: d.buyQty ?? undefined, getQty: d.getQty ?? undefined,
    scope: (d.scope || "all") as DiscountRule["scope"], products: (d.products || []).map(String), brands: d.brands || [], categories: (d.categories || []).map(String), customers: (d.customers || []).map(String),
  }));
  const gifts: GiftRule[] = gs.map((g) => ({
    _id: String(g._id), name: g.name, scope: (g.scope || "all") as GiftRule["scope"], products: (g.products || []).map(String), brands: g.brands || [], categories: (g.categories || []).map(String),
    slabs: (g.slabs || []).map((s) => ({ minValue: s.minValue || 0, qty: s.qty || 1, rewards: (s.rewards || []).map(String) })),
  }));
  return { discounts, gifts, meta: { discounts: ds, gifts: gs } };
}

/* ---------------- shared CRUD + approval for discounts, gift offers and promo codes ---------------- */

export const OFFER_MODELS = { discount: Discount, gift: GiftOffer, promo: Promo } as const;
export type OfferKind = keyof typeof OFFER_MODELS;
const LABEL: Record<OfferKind, string> = { discount: "Discount", gift: "Gift offer", promo: "Promo code" };

export async function saveOffer(kind: OfferKind, user: AuthUser, data: Record<string, unknown>, id?: string) {
  const M = OFFER_MODELS[kind] as unknown as Model<Record<string, unknown>>;
  const { $hist, ...appr } = approvalFields(user, id ? "Edited" : "Created");
  if (id) {
    const doc = await M.findById(id);
    if (!doc) throw notFound();
    doc.set({ ...data, ...appr });
    (doc.get("history") as unknown[]).push($hist);
    await doc.save();
    return doc;
  }
  return M.create({ ...data, ...appr, createdBy: user.id, createdByName: user.name, history: [$hist] });
}

/** Admin decides: approve / reject / pause / resume. */
export async function decideOffer(kind: OfferKind, id: string, user: AuthUser, action: string, note?: string) {
  if (user.role !== "admin") throw forbidden(`Only the administrator can approve a ${LABEL[kind].toLowerCase()}`);
  const M = OFFER_MODELS[kind] as unknown as Model<Record<string, unknown>>;
  const doc = await M.findById(id);
  if (!doc) throw notFound();
  const st = doc.get("status");
  const next = action === "approve" ? "approved" : action === "reject" ? "rejected" : action === "pause" ? "paused" : action === "resume" ? "approved" : null;
  if (!next) throw bad("Unknown action");
  if (action === "approve" && st === "approved") throw bad("Already approved");
  if (action === "pause" && st !== "approved") throw bad("Only an active offer can be paused");
  if (action === "resume" && st !== "paused") throw bad("Only a paused offer can be resumed");
  if (action === "reject" && !String(note || "").trim()) throw bad("Give a reason for rejecting");
  doc.set({ status: next, decisionNote: String(note || "").trim() });
  if (next === "approved") doc.set({ approvedBy: user.id, approvedByName: user.name, approvedAt: new Date() });
  (doc.get("history") as unknown[]).push({ at: new Date(), userName: user.name, action: { approve: "Approved", reject: "Rejected", pause: "Paused", resume: "Resumed" }[action], note });
  await doc.save();
  return doc;
}
