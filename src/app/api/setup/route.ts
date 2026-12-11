import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { dbConnect } from "@/lib/db";
import { errorResponse, bad } from "@/lib/api";
import { User, Location, TaxClass, Category, Settings } from "@/models";
import { signSession, SESSION_COOKIE, LOCATION_COOKIE } from "@/lib/session";

export async function GET() {
  try {
    await dbConnect();
    return NextResponse.json({ needsSetup: (await User.countDocuments()) === 0 });
  } catch (e) { return errorResponse(e); }
}

const schema = z.object({
  name: z.string().min(2), email: z.string().email(), password: z.string().min(8, "Password must be at least 8 characters"),
  phone: z.string().optional(),
  storeName: z.string().min(2), storeCode: z.string().min(2).max(6), gstin: z.string().optional(), stateCode: z.string().default("19"),
  address: z.string().optional(), storePhone: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    await dbConnect();
    if ((await User.countDocuments()) > 0) throw bad("Setup has already been completed");
    const d = schema.parse(await req.json());
    await Settings.updateOne({ _id: "app" }, { $setOnInsert: { _id: "app" }, $set: { ownerName: d.name, email: d.email, reportEmails: [d.email] } }, { upsert: true });
    const store = await Location.create({
      type: "store", name: d.storeName, code: d.storeCode.toUpperCase(), gstin: d.gstin, stateCode: d.stateCode,
      address: d.address, phone: d.storePhone, legalName: d.storeName,
    });
    await Location.create({ type: "godown", name: "Main Godown", code: "GDN1", stateCode: d.stateCode, address: d.address });
    // GST defaults for apparel (admin can change any time in Settings → GST)
    const apparel = await TaxClass.create({ name: "Apparel (5% / 18%)", description: "5% up to ₹2,500 per piece, 18% above", slabs: [{ upTo: 2500, rate: 5 }, { upTo: null, rate: 18 }] });
    await TaxClass.create({ name: "GST 5%", slabs: [{ upTo: null, rate: 5 }] });
    await TaxClass.create({ name: "GST 12%", slabs: [{ upTo: null, rate: 12 }] });
    await TaxClass.create({ name: "GST 18%", slabs: [{ upTo: null, rate: 18 }] });
    await TaxClass.create({ name: "Exempt (0%)", slabs: [{ upTo: null, rate: 0 }] });
    const saree = await Category.create({
      name: "Sarees", hsn: "5407", taxClass: apparel._id,
      attributes: [
        { key: "fabric", label: "Fabric", type: "select", options: ["Silk", "Banarasi Silk", "Cotton", "Tant", "Georgette", "Chiffon", "Linen", "Organza", "Tussar", "Jamdani"], required: true },
        { key: "work", label: "Work / Design", type: "select", options: ["Zari", "Embroidery", "Printed", "Handloom", "Kantha", "Sequin", "Plain", "Woven"] },
        { key: "color", label: "Colour", type: "text", variant: true },
        { key: "colorCode", label: "Colour Code", type: "color", variant: true },
      ],
    });
    const inner = await Category.create({
      name: "Inner Garments", hsn: "6212", taxClass: apparel._id,
      attributes: [
        { key: "gender", label: "Gender", type: "select", options: ["Women", "Men", "Girls", "Boys", "Unisex"], required: true },
        { key: "garmentType", label: "Garment Type", type: "select", options: ["Bra", "Panty", "Camisole", "Slip", "Petticoat", "Shapewear", "Vest", "Brief"] },
        { key: "size", label: "Size", type: "select", options: ["XS", "S", "M", "L", "XL", "XXL", "28", "30", "32", "34", "36", "38", "40", "42"], variant: true },
        { key: "cupSize", label: "Cup Size", type: "select", options: ["A", "B", "C", "D", "DD", "E"], variant: true },
        { key: "color", label: "Colour", type: "text", variant: true },
        { key: "colorCode", label: "Colour Code", type: "color", variant: true },
      ],
    });
    for (const n of ["Banarasi", "Tant", "Silk", "Cotton", "Designer"]) await Category.create({ name: n, parent: saree._id });
    for (const n of ["Bra", "Panty", "Petticoat", "Camisole"]) await Category.create({ name: n, parent: inner._id });
    await Category.create({ name: "Blouses", hsn: "6206", taxClass: apparel._id, attributes: [
      { key: "size", label: "Size", type: "select", options: ["32", "34", "36", "38", "40", "42", "44"], variant: true },
      { key: "color", label: "Colour", type: "text", variant: true },
    ] });

    const user = await User.create({ name: d.name, email: d.email, phone: d.phone, role: "admin", passwordHash: await bcrypt.hash(d.password, 10) });
    const token = await signSession({ sub: String(user._id), role: "admin", name: user.name, locs: [], tv: 0 });
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
    res.cookies.set(LOCATION_COOKIE, String(store._id), { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    return res;
  } catch (e) { return errorResponse(e); }
}
