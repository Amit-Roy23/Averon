import { route, body, allowedLocations } from "@/lib/api";
import { Location } from "@/models";

export const GET = route(async ({ user }) => {
  const allowed = allowedLocations(user);
  const q: Record<string, unknown> = allowed ? { $or: [{ _id: { $in: allowed } }, { type: "godown" }] } : {};
  return { locations: await Location.find(q).sort({ type: -1, createdAt: 1 }).lean() };
});

export const POST = route(async ({ req }) => {
  const d = await body<Record<string, unknown>>(req);
  const loc = await Location.create(d);
  return { location: loc };
}, { perm: "locations.manage" });
