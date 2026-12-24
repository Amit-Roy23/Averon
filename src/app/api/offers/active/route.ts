import { route, bad, assertLocation } from "@/lib/api";
import { activeOffers } from "@/lib/offers";
import { giftRewardInfo } from "@/lib/offer-info";

/** Approved, current discounts and gift offers for a store – used by the billing screen. */
export const GET = route(async ({ req, user }) => {
  const location = req.nextUrl.searchParams.get("location");
  if (!location) throw bad("Select a store");
  assertLocation(user, location);
  const { discounts, gifts, meta } = await activeOffers(location);
  const rewards = await giftRewardInfo(gifts.flatMap((g) => g.slabs.flatMap((s) => s.rewards)), location);
  return {
    discounts, gifts, rewards: Object.fromEntries(rewards),
    info: {
      discounts: meta.discounts.map((d) => ({ _id: String(d._id), name: d.name, validTo: d.validTo })),
      gifts: meta.gifts.map((g) => ({ _id: String(g._id), name: g.name, validTo: g.validTo })),
    },
  };
}, { perm: "pos" });
