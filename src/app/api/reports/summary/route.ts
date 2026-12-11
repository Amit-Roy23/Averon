import { route, locationFilter } from "@/lib/api";
import { buildSummary } from "@/lib/reports";
import { dayRange, ymd } from "@/lib/format";

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const locs = await locationFilter(user, sp.get("location"));
  const from = sp.get("from") || ymd(), to = sp.get("to") || from;
  const { start, end } = dayRange(from, to);
  const operator = user.role === "operator" && sp.get("mine") ? user.id : sp.get("operator") || undefined;
  return { from, to, summary: await buildSummary({ start, end, locations: locs, operator }) };
}, { perm: ["reports.view", "dayclose"] });
