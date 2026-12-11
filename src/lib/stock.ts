import { Types } from "mongoose";
import { Stock, StockLedger, Settings } from "@/models";
import { bad } from "./api";

export type StockMove = {
  location: string | Types.ObjectId; product: string | Types.ObjectId; variant: string | Types.ObjectId;
  change: number; kind: string; name?: string;
  refType?: string; ref?: string | Types.ObjectId; refNo?: string; note?: string; user?: string;
};

async function applyOne(m: StockMove, allowNegative: boolean) {
  const filter: Record<string, unknown> = { location: m.location, variant: m.variant };
  if (m.change < 0 && !allowNegative) filter.qty = { $gte: -m.change };
  const res = await Stock.findOneAndUpdate(
    filter,
    { $inc: { qty: m.change }, $setOnInsert: { product: m.product } },
    { new: true, upsert: m.change > 0 || allowNegative },
  ).lean();
  if (!res) {
    const cur = await Stock.findOne({ location: m.location, variant: m.variant }).lean();
    throw bad(`Insufficient stock for ${m.name || "item"} (available: ${cur?.qty ?? 0}, required: ${-m.change})`);
  }
  return res.qty as number;
}

/**
 * Applies several stock movements. If one fails (insufficient stock) the
 * already-applied moves are reverted so stock never ends up half-updated.
 */
export async function applyStock(moves: StockMove[], opts: { allowNegative?: boolean } = {}) {
  const settings = await Settings.findById("app").lean();
  const allowNegative = opts.allowNegative ?? !!settings?.allowNegativeStock;
  // merge same location+variant moves
  const merged = new Map<string, StockMove>();
  for (const m of moves) {
    if (!m.change) continue;
    const k = `${m.location}|${m.variant}|${m.kind}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...prev, change: prev.change + m.change } : { ...m });
  }
  const list = [...merged.values()].filter((m) => m.change !== 0).sort((a, b) => a.change - b.change); // decrements first
  const done: { m: StockMove; balance: number }[] = [];
  try {
    for (const m of list) done.push({ m, balance: await applyOne(m, allowNegative) });
  } catch (e) {
    for (const d of done) await Stock.updateOne({ location: d.m.location, variant: d.m.variant }, { $inc: { qty: -d.m.change } });
    throw e;
  }
  if (done.length) {
    await StockLedger.insertMany(done.map(({ m, balance }) => ({
      location: m.location, product: m.product, variant: m.variant, change: m.change, balance,
      kind: m.kind, refType: m.refType, ref: m.ref, refNo: m.refNo, note: m.note, user: m.user,
    })));
  }
}
