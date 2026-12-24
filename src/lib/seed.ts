import bcrypt from "bcryptjs";
import type { Types } from "mongoose";
import { dbConnect } from "./db";
import { applyStock } from "./stock";
import { nextBarcode } from "./counters";
import { User, Location, TaxClass, Category, Settings, Salesperson, Product, Customer, Counter, Discount, GiftOffer } from "@/models";

/** Demo logins created on a fresh database. Change the passwords from Admin → Users after going live. */
export const DEMO_USERS = [
  { role: "admin", label: "Admin", name: "Suparna Banerjee", email: "admin@averon.in", password: "Admin@123" },
  { role: "manager", label: "Manager", name: "Store Manager", email: "manager@averon.in", password: "Manager@123" },
  { role: "accountant", label: "Accountant", name: "Accounts", email: "accounts@averon.in", password: "Accounts@123" },
  { role: "operator", label: "Operator (Billing)", name: "Rina (Sales)", email: "operator@averon.in", password: "Operator@123" },
] as const;

const ADDRESS = "12A, SMP Sarani, Barrackpore";

let seeding: Promise<void> | null = null;

/**
 * Makes sure the database has a business set up. On an empty database (first
 * visit after deploying) it creates the store, godown, GST classes, categories,
 * demo users and a few demo products, so nobody has to go through a setup page.
 */
export async function ensureSeeded() {
  await dbConnect();
  if (await User.exists({})) return;
  if (!seeding) seeding = runSeed().finally(() => { seeding = null; });
  await seeding;
}

async function runSeed() {
  // Claim the seed atomically: with several serverless instances only one may run it.
  const claim = await Counter.findOneAndUpdate({ _id: "SEED" }, { $setOnInsert: { seq: 1 } }, { upsert: true, includeResultMetadata: true });
  if (claim.lastErrorObject?.updatedExisting) {
    // another instance is seeding – wait for it (max ~15s)
    for (let i = 0; i < 30 && !(await User.exists({})); i++) await new Promise((r) => setTimeout(r, 500));
    return;
  }
  try {
    await seed();
  } catch (e) {
    await Counter.deleteOne({ _id: "SEED" });
    throw e;
  }
}

async function seed() {
  await Settings.updateOne({ _id: "app" }, {
    $setOnInsert: { _id: "app" },
    $set: { businessName: "Averon", tagline: "Sarees & Ethnic Wear", ownerName: "Suparna Banerjee", phone: "+91 98362 34500", address: `${ADDRESS}, Kolkata - 700120` },
  }, { upsert: true });

  const store = await Location.findOneAndUpdate({ code: "AVR1" }, {
    $setOnInsert: {
      type: "store", name: "Averon Barrackpore", code: "AVR1", legalName: "Averon", address: ADDRESS, city: "Kolkata", pincode: "700120",
      phone: "+91 98362 34500", stateCode: "19", invoicePrefix: "AVR1",
    },
  }, { upsert: true, new: true });
  const godown = await Location.findOneAndUpdate({ code: "GDN1" }, {
    $setOnInsert: { type: "godown", name: "Main Godown", code: "GDN1", address: ADDRESS, city: "Kolkata", pincode: "700120", stateCode: "19" },
  }, { upsert: true, new: true });

  const tax = async (name: string, slabs: { upTo: number | null; rate: number }[], description?: string) =>
    TaxClass.findOneAndUpdate({ name }, { $setOnInsert: { name, slabs, description } }, { upsert: true, new: true });
  const apparel = await tax("Apparel (5% / 18%)", [{ upTo: 2500, rate: 5 }, { upTo: null, rate: 18 }], "5% up to ₹2,500 per piece, 18% above");
  const gst5 = await tax("GST 5%", [{ upTo: null, rate: 5 }]);
  await tax("GST 12%", [{ upTo: null, rate: 12 }]);
  const gst18 = await tax("GST 18%", [{ upTo: null, rate: 18 }]);
  await tax("Exempt (0%)", [{ upTo: null, rate: 0 }]);

  const cat = async (name: string, data: Record<string, unknown> = {}, parent?: unknown) =>
    Category.findOneAndUpdate({ name, parent: parent ?? null }, { $setOnInsert: { name, parent: parent ?? null, ...data } }, { upsert: true, new: true });
  const saree = await cat("Sarees", {
    hsn: "5407", taxClass: apparel._id,
    attributes: [
      { key: "fabric", label: "Fabric", type: "select", options: ["Silk", "Banarasi Silk", "Cotton", "Tant", "Georgette", "Chiffon", "Linen", "Organza", "Tussar", "Jamdani"], required: true },
      { key: "work", label: "Work / Design", type: "select", options: ["Zari", "Embroidery", "Printed", "Handloom", "Kantha", "Sequin", "Plain", "Woven"] },
      { key: "color", label: "Colour", type: "text", variant: true },
      { key: "colorCode", label: "Colour Code", type: "color", variant: true },
    ],
  });
  const inner = await cat("Inner Garments", {
    hsn: "6212", taxClass: apparel._id, branded: true,
    attributes: [
      { key: "gender", label: "Gender", type: "select", options: ["Women", "Men", "Girls", "Boys", "Unisex"], required: true },
      { key: "garmentType", label: "Garment Type", type: "select", options: ["Bra", "Panty", "Camisole", "Slip", "Petticoat", "Shapewear", "Vest", "Brief"] },
      { key: "size", label: "Size", type: "select", options: ["XS", "S", "M", "L", "XL", "XXL", "28", "30", "32", "34", "36", "38", "40", "42"], variant: true },
      { key: "cupSize", label: "Cup Size", type: "select", options: ["A", "B", "C", "D", "DD", "E"], variant: true },
      { key: "color", label: "Colour", type: "text", variant: true },
      { key: "colorCode", label: "Colour Code", type: "color", variant: true },
    ],
  });
  const sub: Record<string, { _id: Types.ObjectId }> = {};
  for (const n of ["Banarasi", "Tant", "Silk", "Cotton", "Designer"]) sub[n] = await cat(n, {}, saree._id);
  for (const n of ["Bra", "Panty", "Petticoat", "Camisole"]) sub[n] = await cat(n, {}, inner._id);
  await cat("Blouses", {
    hsn: "6206", taxClass: apparel._id,
    attributes: [
      { key: "size", label: "Size", type: "select", options: ["32", "34", "36", "38", "40", "42", "44"], variant: true },
      { key: "color", label: "Colour", type: "text", variant: true },
    ],
  });

  const packing = await cat("Gifts & Packing", { hsn: "6601", taxClass: gst5._id, attributes: [] });

  for (const n of ["Mitali", "Rakhi"]) {
    await Salesperson.findOneAndUpdate({ name: n, location: store._id }, { $setOnInsert: { name: n, location: store._id, active: true } }, { upsert: true });
  }
  await Customer.findOneAndUpdate({ phone: "9830012345" }, {
    $setOnInsert: { name: "Ananya Ghosh", phone: "9830012345", type: "b2c", address: "45/2, B.T. Road, Sodepur\nKolkata - 700110", stateCode: "19", discountPct: 5 },
  }, { upsert: true });

  // ---- demo products with opening stock (only on a fresh catalogue)
  if (!(await Product.exists({}))) {
    type V = { attrs: Record<string, string>; mrp: number; retail: number; wholesale: number; cost: number; storeQty: number; godownQty: number; barcode?: string };
    const items: { name: string; articleNo: string; category: Types.ObjectId; subcategory: Types.ObjectId; hsn: string; attrs: Record<string, string>; brand?: string; reorder: number; variants: V[] }[] = [
      { name: "Banarasi Silk Saree", articleNo: "BS-101", category: saree._id, subcategory: sub.Banarasi._id, hsn: "5407", attrs: { fabric: "Banarasi Silk", work: "Zari" }, reorder: 2,
        variants: [
          { attrs: { color: "Maroon", colorCode: "#7a1430" }, mrp: 6500, retail: 5900, wholesale: 5200, cost: 4100, storeQty: 4, godownQty: 6 },
          { attrs: { color: "Royal Blue", colorCode: "#1d3f8f" }, mrp: 6500, retail: 5900, wholesale: 5200, cost: 4100, storeQty: 3, godownQty: 5 },
        ] },
      { name: "Bengal Tant Saree", articleNo: "TT-220", category: saree._id, subcategory: sub.Tant._id, hsn: "5208", attrs: { fabric: "Tant", work: "Handloom" }, reorder: 3,
        variants: [
          { attrs: { color: "White-Red", colorCode: "#c8102e" }, mrp: 1450, retail: 1250, wholesale: 1050, cost: 820, storeQty: 8, godownQty: 12 },
          { attrs: { color: "Mustard", colorCode: "#d4a017" }, mrp: 1450, retail: 1250, wholesale: 1050, cost: 820, storeQty: 6, godownQty: 10 },
        ] },
      { name: "Cotton Printed Saree", articleNo: "CP-305", category: saree._id, subcategory: sub.Cotton._id, hsn: "5208", attrs: { fabric: "Cotton", work: "Printed" }, reorder: 3,
        variants: [{ attrs: { color: "Teal", colorCode: "#147a74" }, mrp: 950, retail: 850, wholesale: 700, cost: 520, storeQty: 10, godownQty: 15 }] },
      { name: "Padded T-Shirt Bra", articleNo: "JK-1722", category: inner._id, subcategory: sub.Bra._id, hsn: "6212", brand: "Jockey", attrs: { gender: "Women", garmentType: "Bra" }, reorder: 4,
        variants: [
          { attrs: { size: "32", cupSize: "B", color: "Skin" }, mrp: 699, retail: 699, wholesale: 600, cost: 470, storeQty: 6, godownQty: 10, barcode: "8901234560011" },
          { attrs: { size: "34", cupSize: "B", color: "Skin" }, mrp: 699, retail: 699, wholesale: 600, cost: 470, storeQty: 6, godownQty: 10, barcode: "8901234560028" },
          { attrs: { size: "36", cupSize: "C", color: "Black" }, mrp: 749, retail: 749, wholesale: 640, cost: 500, storeQty: 2, godownQty: 8, barcode: "8901234560035" },
        ] },
      { name: "Cotton Petticoat", articleNo: "PC-010", category: inner._id, subcategory: sub.Petticoat._id, hsn: "6208", attrs: { gender: "Women", garmentType: "Petticoat" }, reorder: 5,
        variants: [{ attrs: { size: "L", color: "Black" }, mrp: 350, retail: 299, wholesale: 240, cost: 160, storeQty: 12, godownQty: 30 }] },
    ];
    for (const it of items) {
      const variants = [];
      for (const v of it.variants) {
        variants.push({ barcode: v.barcode || (await nextBarcode("AV")), attrs: v.attrs, mrp: v.mrp, retailPrice: v.retail, wholesalePrice: v.wholesale, costPrice: v.cost });
      }
      const p = await Product.create({
        name: it.name, articleNo: it.articleNo, category: it.category, subcategory: it.subcategory, brand: it.brand, branded: !!it.brand,
        attrs: it.attrs, hsn: it.hsn, taxClass: apparel._id, taxInclusive: true, reorderLevel: it.reorder, variants,
      });
      const moves = p.variants.flatMap((pv, i) => [
        { location: store._id, product: p._id, variant: pv._id, change: it.variants[i].storeQty, kind: "opening", name: it.name, note: "Demo opening stock" },
        { location: godown._id, product: p._id, variant: pv._id, change: it.variants[i].godownQty, kind: "opening", name: it.name, note: "Demo opening stock" },
      ]);
      await applyStock(moves);
    }

    // ---- gift item (₹1 incl. GST) and shopping bag (₹0.01), each with its own barcode
    const umbrella = await Product.create({ name: "Averon Umbrella (Gift)", kind: "gift", category: packing._id, hsn: "6601", taxClass: gst5._id, taxInclusive: true, reorderLevel: 5,
      variants: [{ barcode: "GFT0001", attrs: {}, mrp: 1, retailPrice: 1, wholesalePrice: 1, costPrice: 120 }] });
    const bag = await Product.create({ name: "Averon Shopping Bag", kind: "bag", category: packing._id, hsn: "4819", taxClass: gst18._id, taxInclusive: true, reorderLevel: 50,
      variants: [{ barcode: "BAG0001", attrs: {}, mrp: 0.01, retailPrice: 0.01, wholesalePrice: 0.01, costPrice: 4 }] });
    await applyStock([
      { location: store._id, product: umbrella._id, variant: umbrella.variants[0]._id, change: 20, kind: "opening", name: umbrella.name, note: "Demo opening stock" },
      { location: store._id, product: bag._id, variant: bag.variants[0]._id, change: 200, kind: "opening", name: bag.name, note: "Demo opening stock" },
    ]);

    // ---- sample offers, already approved by the admin (valid for 90 days)
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + 90 * 86400000 - 1);
    const ok = { status: "approved" as const, createdByName: "Suparna Banerjee", approvedByName: "Suparna Banerjee", approvedAt: new Date(), validFrom: from, validTo: to,
      history: [{ at: new Date(), userName: "Suparna Banerjee", action: "approved" }] };
    await GiftOffer.create({ name: "Umbrella on ₹3,500 Jockey shopping", description: "Free umbrella when non-discounted Jockey items reach ₹3,500", scope: "brands" as const, brands: ["Jockey"],
      slabs: [{ minValue: 3500, qty: 1, rewards: [umbrella.variants[0]._id] }], ...ok });
    await Discount.create({ name: "Tant Festive 10%", description: "10% off all Tant sarees", type: "percent", value: 10, scope: "categories" as const, categories: [sub.Tant._id], ...ok });
  }

  // ---- users last: their existence marks the seed as complete
  const hashes = await Promise.all(DEMO_USERS.map((u) => bcrypt.hash(u.password, 10)));
  for (const [i, u] of DEMO_USERS.entries()) {
    await User.findOneAndUpdate({ email: u.email }, {
      $setOnInsert: { name: u.name, email: u.email, role: u.role, passwordHash: hashes[i], locations: u.role === "admin" ? [] : [store._id], active: true },
    }, { upsert: true });
  }
}
