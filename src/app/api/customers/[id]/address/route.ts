import { route, body, notFound, bad } from "@/lib/api";
import { Customer } from "@/models";

/** Save a delivery address on the customer (used from the address-label print). */
export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = await body<{ address?: string }>(req);
  const address = String(d.address ?? "").trim();
  if (address.length > 500) throw bad("Address is too long");
  const c = await Customer.findByIdAndUpdate(params.id, { $set: { address } }, { new: true }).select("name phone address").lean();
  if (!c) throw notFound();
  return { customer: c };
}, { perm: ["customers.manage", "pos"] });
