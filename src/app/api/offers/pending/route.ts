import { route } from "@/lib/api";
import { Discount, GiftOffer, Promo } from "@/models";

/** Count of offers waiting for the administrator (sidebar badge / approval inbox). */
export const GET = route(async () => {
  const [discount, gift, promo] = await Promise.all([Discount.countDocuments({ status: "pending" }), GiftOffer.countDocuments({ status: "pending" }), Promo.countDocuments({ status: "pending" })]);
  return { discount, gift, promo, total: discount + gift + promo };
}, { perm: ["promos.manage", "offers.approve"] });
