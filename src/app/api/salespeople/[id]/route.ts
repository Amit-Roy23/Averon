import { route, body, notFound } from "@/lib/api";
import { Salesperson } from "@/models";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = await body<Record<string, unknown>>(req);
  if (d.location === "") d.location = null;
  const s = await Salesperson.findByIdAndUpdate(params.id, d, { new: true });
  if (!s) throw notFound();
  return { salesperson: s };
}, { perm: "salespeople.manage" });
