import { route, body, allowedLocations } from "@/lib/api";
import { Salesperson } from "@/models";

export const GET = route(async ({ user, req }) => {
  const allowed = allowedLocations(user);
  const loc = req.nextUrl.searchParams.get("location");
  const q: Record<string, unknown> = {};
  if (allowed) q.$or = [{ location: { $in: allowed } }, { location: null }];
  else if (loc) q.$or = [{ location: loc }, { location: null }];
  if (req.nextUrl.searchParams.get("active")) q.active = true;
  return { salespeople: await Salesperson.find(q).populate("location", "name").sort({ name: 1 }).lean() };
});

export const POST = route(async ({ req }) => {
  const d = await body<Record<string, unknown>>(req);
  if (!d.location) d.location = null;
  return { salesperson: await Salesperson.create(d) };
}, { perm: "salespeople.manage" });
