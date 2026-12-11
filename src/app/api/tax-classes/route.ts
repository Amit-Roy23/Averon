import { taxClassSchema as schema } from "@/lib/validators";
import { route, body } from "@/lib/api";
import { TaxClass } from "@/models";

export const GET = route(async () => ({ taxClasses: await TaxClass.find().sort({ name: 1 }).lean() }));


export const POST = route(async ({ req }) => {
  const d = schema.parse(await body(req));
  return { taxClass: await TaxClass.create(d) };
}, { perm: "settings.manage" });
