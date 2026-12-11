import { route, body } from "@/lib/api";
import { cleanPromo } from "@/lib/validators";
import { Promo } from "@/models";

export const GET = route(async () => ({ promos: await Promo.find().populate("locations", "name").sort({ createdAt: -1 }).lean() }), { perm: "promos.manage" });

export const POST = route(async ({ req }) => ({ promo: await Promo.create(cleanPromo(await body(req))) }), { perm: "promos.manage" });
