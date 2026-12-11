import { route, body, notFound } from "@/lib/api";
import { Location } from "@/models";

export const PUT = route<{ id: string }>(async ({ req, params }) => {
  const d = await body<Record<string, unknown>>(req);
  delete d._id;
  const loc = await Location.findByIdAndUpdate(params.id, d, { new: true, runValidators: true });
  if (!loc) throw notFound();
  return { location: loc };
}, { perm: "locations.manage" });
