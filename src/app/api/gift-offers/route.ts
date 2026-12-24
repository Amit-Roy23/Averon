import { route, body } from "@/lib/api";
import { GiftOffer } from "@/models";
import { cleanGiftOffer, saveOffer } from "@/lib/offers";
import { giftRewardInfo } from "@/lib/offer-info";

export const GET = route(async () => {
  const offers = await GiftOffer.find().populate("products", "name").populate("categories", "name").populate("locations", "name").sort({ createdAt: -1 }).limit(500).lean();
  const info = await giftRewardInfo(offers.flatMap((o) => (o.slabs || []).flatMap((s) => (s.rewards || []).map(String))));
  return { offers, rewards: Object.fromEntries(info) };
}, { perm: ["promos.manage", "offers.approve"] });

export const POST = route(async ({ req, user }) => ({ offer: await saveOffer("gift", user, await cleanGiftOffer(await body(req))) }), { perm: "promos.manage" });
