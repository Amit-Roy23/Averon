import { route, body } from "@/lib/api";
import { Discount } from "@/models";
import { cleanDiscount, saveOffer } from "@/lib/offers";

export const GET = route(async () => ({
  discounts: await Discount.find().populate("products", "name").populate("categories", "name").populate("customers", "name phone").populate("locations", "name").sort({ createdAt: -1 }).limit(500).lean(),
}), { perm: ["promos.manage", "offers.approve"] });

export const POST = route(async ({ req, user }) => ({ discount: await saveOffer("discount", user, cleanDiscount(await body(req))) }), { perm: "promos.manage" });
