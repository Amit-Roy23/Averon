import { route, activeLocation, allowedLocations } from "@/lib/api";
import { Location, Settings } from "@/models";
import { PERMISSIONS } from "@/lib/constants";

export const GET = route(async ({ user }) => {
  const allowed = allowedLocations(user);
  const locations = await Location.find(allowed ? { _id: { $in: allowed } } : { active: true }).sort({ type: -1, createdAt: 1 }).lean();
  // operators may also see godowns (for stock view & transfer requests)
  const godowns = allowed ? await Location.find({ type: "godown", active: true }).lean() : [];
  const settings = await Settings.findById("app").select("businessName tagline discountMode labelPrinter").lean();
  return {
    user: { ...user, permissions: PERMISSIONS[user.role] },
    activeLocation: await activeLocation(user),
    locations: [...locations.map((l) => ({ l, selectable: true })), ...godowns.filter((g) => !allowed?.includes(String(g._id))).map((l) => ({ l, selectable: false }))].map(({ l, selectable }) => ({ selectable, _id: String(l._id), name: l.name, code: l.code, type: l.type, printer: l.printer, invoiceTemplate: l.invoiceTemplate, laserTemplate: l.laserTemplate, thermalTemplate: l.thermalTemplate, afterBillAction: l.afterBillAction, stateCode: l.stateCode })),
    settings,
  };
});
