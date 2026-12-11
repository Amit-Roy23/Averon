import { route } from "@/lib/api";
import { visibleStockLocations, pickLocations, stockMatrix } from "@/lib/inventory";

/** Item-wise stock with one column per outlet / godown, plus category-wise totals. */
export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const visible = await visibleStockLocations(user);
  const locations = pickLocations(visible, sp.get("location"));
  return stockMatrix({
    locations, q: sp.get("q"), category: sp.get("category"), onlyInStock: sp.get("inStock") === "1",
    page: Number(sp.get("page")) || 1, limit: Number(sp.get("limit")) || 100, showCost: user.role !== "operator",
  });
}, { perm: "inventory.view" });
