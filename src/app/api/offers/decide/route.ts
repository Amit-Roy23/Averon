import { route, body, bad } from "@/lib/api";
import { decideOffer, OFFER_MODELS, type OfferKind } from "@/lib/offers";

/** Administrator approves / rejects / pauses / resumes a discount, gift offer or promo code. */
export const POST = route(async ({ req, user }) => {
  const d = await body<{ kind: OfferKind; id: string; action: string; note?: string }>(req);
  if (!(d.kind in OFFER_MODELS)) throw bad("Unknown offer type");
  const doc = await decideOffer(d.kind, d.id, user, d.action, d.note);
  return { status: doc.get("status") };
}, { perm: "offers.approve" });
