import { route } from "@/lib/api";
import { findValidPromo } from "@/lib/validators";


export const GET = route(async ({ req }) => {
  const code = req.nextUrl.searchParams.get("code") || "";
  const location = req.nextUrl.searchParams.get("location") || "";
  const p = await findValidPromo(code, location);
  return { promo: { code: p.code, type: p.type, value: p.value, minAmount: p.minAmount, maxDiscount: p.maxDiscount, description: p.description } };
}, { perm: "pos" });
