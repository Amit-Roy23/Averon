import { route, body } from "@/lib/api";
import { cleanPromo } from "@/lib/validators";
import { Promo } from "@/models";
import { saveOffer } from "@/lib/offers";

export const GET = route(async () => ({ promos: await Promo.find().populate("locations", "name").sort({ createdAt: -1 }).lean() }), { perm: ["promos.manage", "offers.approve"] });

/** Manager-created promo codes work only after the admin approves them. */
export const POST = route(async ({ req, user }) => {
  const d = cleanPromo(await body(req)); delete d._id; delete d.usedCount; delete d.status; delete d.history;
  return { promo: await saveOffer("promo", user, d) };
}, { perm: "promos.manage" });
