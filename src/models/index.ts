import mongoose, { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const opts = { timestamps: true } as const;
const ObjectId = Schema.Types.ObjectId;

function mk<T extends Schema>(name: string, schema: T) {
  return (models[name] as Model<InferSchemaType<T>>) || model(name, schema);
}

/* ---------------- Users & org ---------------- */
const UserSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["admin", "manager", "accountant", "operator"], required: true },
  locations: [{ type: ObjectId, ref: "Location" }],
  active: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 0 },
  lastLoginAt: Date,
}, opts);
export const User = mk("User", UserSchema);

const LocationSchema = new Schema({
  type: { type: String, enum: ["store", "godown"], required: true },
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, uppercase: true, trim: true, unique: true },
  legalName: String,
  address: String,
  city: String,
  pincode: String,
  phone: String,
  email: String,
  gstin: { type: String, uppercase: true, trim: true },
  stateCode: { type: String, default: "19" },
  invoicePrefix: String,
  invoiceTemplate: { type: Number, default: 1, min: 1, max: 8 },
  printer: { type: String, enum: ["laser", "thermal"], default: "laser" },
  laserTemplate: { type: Number, min: 1, max: 6 },     // counter billing on A4/A5 laser
  thermalTemplate: { type: Number, min: 7, max: 8 },   // counter billing on thermal roll
  afterBillAction: { type: String, enum: ["ask", "print", "whatsapp", "both"], default: "ask" },
  terms: { type: String, default: "Goods once sold will not be taken back for cash. Exchange / credit note within 7 days with invoice." },
  footerNote: { type: String, default: "Thank you for shopping with us!" },
  bankDetails: String,
  upiId: String,
  active: { type: Boolean, default: true },
}, opts);
export const Location = mk("Location", LocationSchema);

const SalespersonSchema = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true },
  phone: String,
  location: { type: ObjectId, ref: "Location" },
  active: { type: Boolean, default: true },
}, opts);
export const Salesperson = mk("Salesperson", SalespersonSchema);

/* ---------------- Catalogue ---------------- */
const TaxClassSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  description: String,
  slabs: [{ _id: false, upTo: { type: Number, default: null }, rate: { type: Number, required: true } }],
}, opts);
export const TaxClass = mk("TaxClass", TaxClassSchema);

const AttributeDefSchema = new Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, enum: ["text", "number", "select", "color"], default: "text" },
  options: [String],
  required: { type: Boolean, default: false },
  variant: { type: Boolean, default: false }, // varies per barcode (size / colour)
}, { _id: false });

const CategorySchema = new Schema({
  name: { type: String, required: true, trim: true },
  parent: { type: ObjectId, ref: "Category", default: null },
  hsn: String,
  taxClass: { type: ObjectId, ref: "TaxClass" },
  attributes: [AttributeDefSchema],
  branded: { type: Boolean, default: false }, // new products default to supplier barcodes
  active: { type: Boolean, default: true },
}, opts);
CategorySchema.index({ parent: 1, name: 1 }, { unique: true });
export const Category = mk("Category", CategorySchema);

const VariantSchema = new Schema({
  barcode: { type: String, required: true, trim: true },
  attrs: { type: Map, of: String, default: {} },
  mrp: { type: Number, default: 0 },
  retailPrice: { type: Number, default: 0 },
  wholesalePrice: { type: Number, default: 0 },
  discountPct: { type: Number, default: 0 },
  costPrice: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
});

const ProductSchema = new Schema({
  name: { type: String, required: true, trim: true },
  articleNo: { type: String, trim: true },
  category: { type: ObjectId, ref: "Category", required: true },
  subcategory: { type: ObjectId, ref: "Category" },
  brand: String,
  branded: { type: Boolean, default: false },
  attrs: { type: Map, of: String, default: {} },
  hsn: String,
  taxClass: { type: ObjectId, ref: "TaxClass" },
  taxInclusive: { type: Boolean, default: true },
  reorderLevel: { type: Number, default: 0 },
  unit: { type: String, default: "PCS" },
  // regular item, gift item (MRP ₹1 incl. GST, only given through gift offers) or shopping bag (₹0.01, billed only when scanned)
  kind: { type: String, enum: ["regular", "gift", "bag"], default: "regular" },
  variants: [VariantSchema],
  active: { type: Boolean, default: true },
}, opts);
ProductSchema.index({ "variants.barcode": 1 }, { unique: true, sparse: true });
ProductSchema.index({ name: "text", articleNo: "text", brand: "text" });
export const Product = mk("Product", ProductSchema);

const StockSchema = new Schema({
  location: { type: ObjectId, ref: "Location", required: true },
  product: { type: ObjectId, ref: "Product", required: true },
  variant: { type: ObjectId, required: true },
  qty: { type: Number, default: 0 },
}, opts);
StockSchema.index({ location: 1, variant: 1 }, { unique: true });
StockSchema.index({ product: 1 });
export const Stock = mk("Stock", StockSchema);

const LedgerSchema = new Schema({
  location: { type: ObjectId, ref: "Location", required: true },
  product: { type: ObjectId, ref: "Product", required: true },
  variant: { type: ObjectId, required: true },
  change: { type: Number, required: true },
  balance: Number,
  kind: { type: String, enum: ["purchase", "purchase_edit", "sale", "sale_edit", "sale_cancel", "return", "transfer_in", "transfer_out", "adjustment", "opening"], required: true },
  refType: String,
  ref: { type: ObjectId },
  refNo: String,
  note: String,
  user: { type: ObjectId, ref: "User" },
}, opts);
LedgerSchema.index({ location: 1, createdAt: -1 });
LedgerSchema.index({ variant: 1, createdAt: -1 });
export const StockLedger = mk("StockLedger", LedgerSchema);

/* ---------------- Parties ---------------- */
const SupplierSchema = new Schema({
  name: { type: String, required: true, trim: true },
  contactPerson: String,
  phone: String, email: String, address: String,
  gstin: { type: String, uppercase: true, trim: true },
  stateCode: String,
  notes: String,
  active: { type: Boolean, default: true },
}, opts);
export const Supplier = mk("Supplier", SupplierSchema);

const CustomerSchema = new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, unique: true, trim: true },
  email: String,
  type: { type: String, enum: ["b2c", "b2b"], default: "b2c" },
  businessName: String,
  gstin: { type: String, uppercase: true, trim: true },
  stateCode: String,
  address: String,
  discountPct: { type: Number, default: 0 },
  notes: String,
}, opts);
export const Customer = mk("Customer", CustomerSchema);

const PromoSchema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: String,
  type: { type: String, enum: ["percent", "flat"], default: "percent" },
  value: { type: Number, required: true },
  minAmount: { type: Number, default: 0 },
  maxDiscount: { type: Number, default: 0 },
  validFrom: Date,
  validTo: Date,
  usageLimit: { type: Number, default: 0 },
  usedCount: { type: Number, default: 0 },
  locations: [{ type: ObjectId, ref: "Location" }],
  active: { type: Boolean, default: true },
  // promo codes created before approvals existed stay usable
  status: { type: String, enum: ["pending", "approved", "rejected", "paused"], default: "approved" },
  createdBy: { type: ObjectId, ref: "User" }, createdByName: String,
  approvedBy: { type: ObjectId, ref: "User" }, approvedByName: String, approvedAt: Date, decisionNote: String,
  history: [{ _id: false, at: Date, userName: String, action: String, note: String }],
}, opts);
export const Promo = mk("Promo", PromoSchema);

const scopeFields = {
  scope: { type: String, enum: ["all", "products", "brands", "categories"], default: "all" },
  products: [{ type: ObjectId, ref: "Product" }],
  brands: [String],
  categories: [{ type: ObjectId, ref: "Category" }],
};
/** Discount scheme: set by a manager, active only after the admin approves it. */
const DiscountSchema = new Schema({
  name: { type: String, required: true, trim: true },
  description: String,
  type: { type: String, enum: ["percent", "flat", "buy_get"], required: true },
  value: { type: Number, default: 0 },
  buyQty: Number, getQty: Number,
  ...scopeFields,
  customers: [{ type: ObjectId, ref: "Customer" }],
  locations: [{ type: ObjectId, ref: "Location" }],
  validFrom: { type: Date, required: true }, validTo: { type: Date, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected", "paused"], default: "pending" },
  createdBy: { type: ObjectId, ref: "User" }, createdByName: String,
  approvedBy: { type: ObjectId, ref: "User" }, approvedByName: String, approvedAt: Date, decisionNote: String,
  history: [{ _id: false, at: Date, userName: String, action: String, note: String }],
}, opts);
DiscountSchema.index({ status: 1, validTo: 1 });
export const Discount = mk("Discount", DiscountSchema);

/** Gift offer: bill-value slabs (discounted items excluded) → gift item(s) from stock. */
const GiftOfferSchema = new Schema({
  name: { type: String, required: true, trim: true },
  description: String,
  ...scopeFields,
  slabs: [{ _id: false, minValue: Number, qty: { type: Number, default: 1 }, rewards: [{ type: ObjectId }] }],
  locations: [{ type: ObjectId, ref: "Location" }],
  validFrom: { type: Date, required: true }, validTo: { type: Date, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected", "paused"], default: "pending" },
  createdBy: { type: ObjectId, ref: "User" }, createdByName: String,
  approvedBy: { type: ObjectId, ref: "User" }, approvedByName: String, approvedAt: Date, decisionNote: String,
  history: [{ _id: false, at: Date, userName: String, action: String, note: String }],
}, opts);
GiftOfferSchema.index({ status: 1, validTo: 1 });
export const GiftOffer = mk("GiftOffer", GiftOfferSchema);

/* ---------------- Purchases ---------------- */
const PurchaseItemSchema = new Schema({
  product: { type: ObjectId, ref: "Product" },
  variant: ObjectId,
  barcode: String,
  name: String,
  attrs: { type: Map, of: String },
  hsn: String,
  qty: Number,
  rate: Number,                         // rate as entered from the supplier bill
  inclusive: { type: Boolean, default: false }, // rate includes GST (back calculation)
  costPrice: Number,                    // unit cost excluding GST (exact)
  gstRate: { type: Number, default: 0 },
  mrp: Number,
  taxable: Number,
  tax: Number,
  total: Number,
}, { _id: false });

const PurchaseSchema = new Schema({
  number: { type: String, required: true, unique: true },
  location: { type: ObjectId, ref: "Location", required: true },
  supplier: { type: ObjectId, ref: "Supplier", required: true },
  supplierInvoiceNo: String,
  invoiceDate: Date,
  items: [PurchaseItemSchema],
  taxable: Number, tax: Number, otherCharges: { type: Number, default: 0 }, total: Number,
  paymentStatus: { type: String, enum: ["unpaid", "partial", "paid"], default: "unpaid" },
  paidAmount: { type: Number, default: 0 },
  payments: [{ _id: false, date: Date, amount: Number, mode: String, reference: String, user: { type: ObjectId, ref: "User" } }],
  dueDate: Date,
  attachment: { fileId: ObjectId, name: String, size: Number },
  notes: String,
  createdBy: { type: ObjectId, ref: "User" },
}, opts);
export const Purchase = mk("Purchase", PurchaseSchema);

/* ---------------- Sales ---------------- */
const SaleItemSchema = new Schema({
  product: { type: ObjectId, ref: "Product" },
  variant: ObjectId,
  barcode: String,
  name: String,
  attrs: { type: Map, of: String },
  hsn: String,
  qty: Number,
  mrp: Number,
  unitPrice: Number,
  discountPct: Number,
  taxInclusive: Boolean,
  gross: Number, lineDiscount: Number, billDiscount: Number, net: Number,
  taxable: Number, gstRate: Number, cgst: Number, sgst: Number, igst: Number, tax: Number, total: Number,
  returnedQty: { type: Number, default: 0 },
  salesperson: { type: ObjectId, ref: "Salesperson" },
  salespersonName: String,
  kind: { type: String, default: "regular" },
  discountFlat: Number, freeQty: Number, discountLabel: String, discountRule: ObjectId,
  giftOffer: String,
}, { _id: true });

const SaleSchema = new Schema({
  number: { type: String, required: true, unique: true },
  location: { type: ObjectId, ref: "Location", required: true },
  saleType: { type: String, enum: ["b2c", "b2b"], default: "b2c" },
  customer: { type: ObjectId, ref: "Customer" },
  customerSnapshot: { name: String, phone: String, email: String, gstin: String, businessName: String, address: String, stateCode: String },
  placeOfSupply: String,
  interState: Boolean,
  items: [SaleItemSchema],
  salesperson: { type: ObjectId, ref: "Salesperson" },
  salespersonName: String,
  customerDiscountPct: Number,
  promo: { code: String, type: { type: String }, value: Number },
  totals: {
    gross: Number, itemDiscount: Number, customerDiscount: Number, promoDiscount: Number,
    taxable: Number, cgst: Number, sgst: Number, igst: Number, tax: Number, total: Number, roundOff: Number, grandTotal: Number, qty: Number,
  },
  payments: [{ _id: false, mode: String, amount: Number, reference: String }],
  creditNoteApplied: { creditNote: { type: ObjectId, ref: "CreditNote" }, number: String, amount: Number },
  offers: [{ _id: false, kind: String, ref: String, name: String, amount: Number, qty: Number, item: String, note: String }],
  changeReturned: { type: Number, default: 0 },
  status: { type: String, enum: ["completed", "cancelled"], default: "completed" },
  notes: String,
  createdBy: { type: ObjectId, ref: "User" },
  createdByName: String,
  history: [{ _id: false, at: Date, user: { type: ObjectId, ref: "User" }, userName: String, action: String, note: String }],
  whatsappSentAt: Date,
}, opts);
SaleSchema.index({ location: 1, createdAt: -1 });
SaleSchema.index({ "customerSnapshot.phone": 1 });
export const Sale = mk("Sale", SaleSchema);

const CreditNoteSchema = new Schema({
  number: { type: String, required: true, unique: true },
  location: { type: ObjectId, ref: "Location", required: true },
  sale: { type: ObjectId, ref: "Sale", required: true },
  saleNumber: String,
  customer: { type: ObjectId, ref: "Customer" },
  customerSnapshot: { name: String, phone: String, gstin: String },
  interState: Boolean,
  items: [{ _id: false, saleItem: ObjectId, product: ObjectId, variant: ObjectId, barcode: String, name: String, hsn: String, qty: Number,
    taxable: Number, gstRate: Number, cgst: Number, sgst: Number, igst: Number, total: Number }],
  taxable: Number, cgst: Number, sgst: Number, igst: Number,
  amount: { type: Number, required: true },
  balance: { type: Number, required: true },
  reason: String,
  status: { type: String, enum: ["active", "redeemed", "expired", "cancelled"], default: "active" },
  validTill: Date,
  otpHash: { type: String, select: false },
  otpExpires: { type: Date, select: false },
  otpAttempts: { type: Number, default: 0, select: false },
  redeemNonce: { type: String, select: false },
  redemptions: [{ _id: false, sale: { type: ObjectId, ref: "Sale" }, saleNumber: String, amount: Number, at: Date, via: String, approvedBy: String }],
  // manager approval when the customer's OTP cannot be used
  approval: {
    status: { type: String, enum: ["pending", "approved", "rejected", "used"] },
    location: { type: ObjectId, ref: "Location" },
    requestedBy: { type: ObjectId, ref: "User" }, requestedByName: String, requestedAt: Date, reason: String,
    decidedBy: { type: ObjectId, ref: "User" }, decidedByName: String, decidedAt: Date,
  },
  createdBy: { type: ObjectId, ref: "User" },
}, opts);
export const CreditNote = mk("CreditNote", CreditNoteSchema);

/* ---------------- Transfers ---------------- */
const TransferSchema = new Schema({
  number: { type: String, required: true, unique: true },
  from: { type: ObjectId, ref: "Location", required: true },
  to: { type: ObjectId, ref: "Location", required: true },
  items: [{ _id: false, product: ObjectId, variant: ObjectId, barcode: String, name: String, attrs: { type: Map, of: String }, qty: Number }],
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
  notes: String,
  requestedBy: { type: ObjectId, ref: "User" }, requestedByName: String,
  decidedBy: { type: ObjectId, ref: "User" }, decidedByName: String, decidedAt: Date, decisionNote: String,
}, opts);
export const Transfer = mk("Transfer", TransferSchema);

/* ---------------- Expenses ---------------- */
const ExpenseSchema = new Schema({
  location: { type: ObjectId, ref: "Location", required: true },
  date: { type: Date, required: true },
  category: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  paidTo: { type: String, trim: true },
  amount: { type: Number, required: true, min: 0.01 },
  mode: { type: String, enum: ["cash", "upi", "card", "bank", "other"], default: "cash" },
  reference: String,
  status: { type: String, enum: ["pending", "cleared", "rejected"], default: "pending" },
  createdBy: { type: ObjectId, ref: "User" }, createdByName: String,
  clearedBy: { type: ObjectId, ref: "User" }, clearedByName: String, clearedAt: Date, clearNote: String,
}, opts);
ExpenseSchema.index({ location: 1, date: -1 });
ExpenseSchema.index({ status: 1, date: -1 });
export const Expense = mk("Expense", ExpenseSchema);

/* ---------------- System ---------------- */
const CounterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mk("Counter", CounterSchema);

const SettingsSchema = new Schema({
  _id: { type: String, default: "app" },
  businessName: { type: String, default: "Averon" },
  tagline: { type: String, default: "Sarees & Ethnic Wear" },
  ownerName: String,
  phone: String,
  email: String,
  address: String,
  reportEmails: [String],
  discountMode: { type: String, enum: ["both", "either"], default: "both" },
  allowNegativeStock: { type: Boolean, default: false },
  creditNoteValidityDays: { type: Number, default: 180 },
  barcodePrefix: { type: String, default: "AV" },
  showDemoLogins: { type: Boolean, default: true },
  /** Thermal sticker printer (roll labels): MRP stickers and transport / address stickers */
  labelPrinter: {
    width: { type: Number, default: 50 },       // one sticker, mm
    height: { type: Number, default: 25 },
    across: { type: Number, default: 1 },       // stickers side by side on the roll
    gap: { type: Number, default: 2 },          // gap between stickers across, mm
    transportWidth: { type: Number, default: 100 },
    transportHeight: { type: Number, default: 75 },
  },
  whatsapp: {
    enabled: { type: Boolean, default: false },
    phoneNumberId: String,
    accessToken: { type: String },
    apiVersion: { type: String, default: "v21.0" },
    invoiceTemplate: String,      // approved template with DOCUMENT header (optional)
    templateLanguage: { type: String, default: "en" },
    otpTemplate: String,          // approved AUTHENTICATION template (optional)
  },
  smtp: { host: String, port: Number, secure: Boolean, user: String, pass: String, from: String },
  lastDailySummary: String,
}, { timestamps: true });
export const Settings = mk("Settings", SettingsSchema);

const DayCloseSchema = new Schema({
  date: String,
  location: { type: ObjectId, ref: "Location" },
  user: { type: ObjectId, ref: "User" },
  userName: String,
  summary: Schema.Types.Mixed,
  emailed: Boolean,
  emailError: String,
}, opts);
export const DayClose = mk("DayClose", DayCloseSchema);

const AuditSchema = new Schema({
  user: { type: ObjectId, ref: "User" }, userName: String,
  action: String, entity: String, entityId: ObjectId, details: Schema.Types.Mixed,
}, opts);
export const AuditLog = mk("AuditLog", AuditSchema);

export { mongoose };
