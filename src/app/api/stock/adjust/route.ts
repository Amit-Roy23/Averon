import { route, body, bad, assertLocation } from "@/lib/api";
import { applyStock } from "@/lib/stock";
import { loadVariants, variantLabel } from "@/lib/catalog";

export const POST = route(async ({ req, user }) => {
  const d = await body<{ location: string; variant: string; change?: number; setTo?: number; note?: string }>(req);
  assertLocation(user, d.location);
  if (!d.note?.trim()) throw bad("Please give a reason for the adjustment");
  const info = (await loadVariants([d.variant])).get(d.variant);
  if (!info) throw bad("Unknown item");
  let change = Number(d.change) || 0;
  if (d.setTo !== undefined && d.setTo !== null) {
    const { Stock } = await import("@/models");
    const cur = await Stock.findOne({ location: d.location, variant: d.variant }).lean();
    change = Number(d.setTo) - (cur?.qty || 0);
  }
  if (!change) return { ok: true, change: 0 };
  await applyStock([{ location: d.location, product: info.product._id, variant: d.variant, change, kind: "adjustment", name: variantLabel(info.product, info.variant), note: d.note, user: user.id }]);
  return { ok: true, change };
}, { perm: "inventory.adjust" });
