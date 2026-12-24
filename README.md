# Averon: Boutique Billing & Inventory

Web software for **Averon™ Sarees & Ethnic Wear**. It covers billing (POS), inventory, purchases, multi-store GST, credit notes, WhatsApp invoices and daily reports. It is responsive, so it works on phones, tablets and desktop counters.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · MongoDB (Mongoose) · deployable on Vercel.

---

## Deploy on Vercel

1. Push this repository to GitHub and **Import** it in Vercel (framework: Next.js; no build settings needed).
2. Create a MongoDB database (MongoDB Atlas works well; in *Network Access* allow `0.0.0.0/0` for Vercel).
3. In Vercel → *Project → Settings → Environment Variables*, add:

| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | ✅ | e.g. `mongodb+srv://user:pass@cluster.xxxx.mongodb.net/averon` |
| `JWT_SECRET` | ✅ | long random string (`openssl rand -hex 32`) |
| `CRON_SECRET` | recommended | random string; Vercel sends it to the daily-summary cron |
| `APP_TIMEZONE` | optional | defaults to `Asia/Kolkata` |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `SMTP_FROM` | optional | e-mail for summaries (can also be set in *Settings → E-mail*) |

4. Deploy and open the site. No setup page is needed: on the first visit to an empty database the app creates the business automatically. That includes the **Averon Barrackpore** store, a **Main Godown**, GST classes (Apparel 5%/18% by price, 5/12/18%, Exempt), starter categories with their attributes, two salespeople, a demo customer and a few demo products with stock. The sign-in page then lists the demo logins; tap one to sign in.

### Demo logins

| Role | Email | Password |
|---|---|---|
| Admin | `admin@averon.in` | `Admin@123` |
| Manager | `manager@averon.in` | `Manager@123` |
| Accountant | `accounts@averon.in` | `Accounts@123` |
| Operator (billing) | `operator@averon.in` | `Operator@123` |

**Before going live:** change these passwords in *Admin → Users*. An account drops off the sign-in page as soon as its password changes. To hide the demo box completely, turn off *Settings → Billing → Show demo logins*.

`vercel.json` schedules the daily summary e-mail at **23:00 IST** (`/api/cron/daily-summary`).

## Run locally

```bash
cp .env.example .env.local   # then fill MONGODB_URI and JWT_SECRET
npm install
npm run dev                  # http://localhost:3000
```

`npm run build` makes a production build; `npm run lint` type-checks.

---

## What's inside

**Roles & access**: Admin → Manager / Accountant → Operators (salesman / sales girl).
- Admin has full control: stores, users, GST, invoice templates, printers and settings.
- Manager approves godown transfers and credit-note overrides, and manages stock and purchases.
- Operators bill, take returns, request transfers and make **new entries** (products, product edits, suppliers, purchases, expenses), **only for the stores assigned to them**. They cannot see other stores' performance, cannot delete purchases, and cannot alter an invoice after it is generated (view / print / WhatsApp only).

**Catalogue**
- Category-wise product entry: pick the category first (Sarees, Inner Garments…). The form then shows that category's own fields, defaults to branded or unbranded per category, suggests a name, and has quick-add buttons for sizes (each size becomes its own item with its own barcode).
- Dynamic categories and sub-categories. Admin defines each category's attributes (e.g. Saree: fabric, work/design, article; Inner garments: gender, type, brand, size, cup size, color, color code), with required / option lists / "creates a variant".
- **Size and Colour** can be added to any product with the *+ Size* / *+ Colour* buttons, even when its category has no such field. Every drop-down (Garment Type, Fabric, Size…) has **+ Add new…**. A new value is saved into the category's list for next time. The quick-size row also has a *+ other* box.
- **Edit** any product from the *Edit* button on the product list, product page or barcode tracking. Edits include changing the category, sub-category or garment type; values already entered are kept.
- Pricing per variant: MRP, retail, wholesale, discount %, cost, plus a **product-level reorder level**.
- Barcodes / item codes: **type them, scan them** (USB/Bluetooth scanner or the 📷 button) **or tap the wand to generate** one (`AV00100001…`). Leaving it empty generates one on save. A code already used by another product is flagged at once.
- **Item type**: *Regular*, *Gift item* (MRP fixed at **₹1 incl. GST**) or *Shopping bag* (fixed at **₹0.01**). Gift items and bags have their own barcode and stock, and are never discounted.
- **GST is compulsory**: a product can't be saved without a GST class (its own or its category's).
- **Item discount % is admin-only.** Managers set discounts through *Offers & Discounts*, which need admin approval.

**Barcode management**
- *Track barcode*: scan, type or use the camera to see the item, prices, discount and GST, stock at every outlet and godown, and its full history (purchases, sales, returns, transfers, adjustments) with links to each document.
- *All barcodes*: every item with outlet-wise stock.
- *Print labels* (**MRP stickers on thermal roll labels**):
  - Pick **one or more purchase invoices**, tick the items and set the sticker count for each (it defaults to the purchased quantity). This is meant for goods received at a remote office without a barcode.
  - You can also search individual variants.
  - The roll size comes from **Settings → Sticker printer**: width × height, 1–4 stickers across, and the gap. Each printed page is exactly one row of the roll, so the thermal label printer stays in sync with the sticker gaps. Set the same size in the printer driver.
  - Presets for common rolls and A4 laser sheets are also available.

**Purchases & stock**
- Purchase entry with scan/new-product, supplier invoice **PDF upload**, payments and dues. Stock is added automatically.
- **Purchase GST**:
  - Each line uses either the **front calculation** (the rate excludes GST, so GST is added on top) or the **back calculation** (the rate includes GST, so GST is taken out and the line total matches the supplier bill exactly). A header switch sets the default.
  - The GST % must be chosen on every line from 0 / 0.25 / 3 / 5 / 12 / 18 / 28.
  - The exact ex-GST cost is stored.
- Stock page: one row per item, including new products with zero stock, with a column for each store and godown, a total, and a category › sub-category panel with piece counts. Tap a quantity to adjust it. Low-stock list and full movement ledger.
- **Godown → store transfers**: operators request them, Manager/Admin approve them (stock moves only on approval).

**Billing (POS)**
- **Customer mobile number is required on every bill.**
- Product search lists every variant separately (size, colour, barcode, price, discount %, GST %, stock here and at other outlets). Each bill line shows its discount and GST %; totals show the CGST/SGST rate.
- USB scanner / **phone camera** scan / search. The camera uses the phone's built-in barcode detector (Android Chrome, iPhone Safari 17+) or a fallback decoder. Features: rear camera in HD, continuous focus, torch, camera switch, continuous scanning while billing, and *type barcode* as a backup. **The camera only works on an https:// address** (your Vercel URL), not on an http:// or LAN IP address.
- USB scanner / camera scan / search, B2C & B2B (wholesale price, GSTIN, IGST for inter-state), salesperson per bill or per item.
- Discounts: item discount, **customer-specific discount**, **promo code**. Admin chooses "either one" or "both". See *Offers & Discounts* below.
- **Gifts**:
  - Earned gifts are **added to the bill automatically and locked**. If several options are offered, the counter picks one.
  - A gift **can't be billed on its own**, beyond the offer's criteria, or left off a bill that qualifies. The only exception is a gift that is out of stock, which is noted on the bill.
  - The screen shows "Add ₹X more to get …" hints.
  - **Gift lines and the offers used are printed on the bill.**
- **Shopping bag** (₹0.01): added only when its barcode is scanned as an item.
- **Rounding**: the invoice total is rounded to the nearest rupee, with no paise on the bill. The database keeps the exact decimal totals and the round-off, so GST always matches the original amounts.
- GST: admin-controlled tax classes and slabs, price-inclusive (backward) or exclusive (forward) calculation, CGST+SGST / IGST, round-off. Each store has its own GSTIN and invoice series (`AVR1/26-27/00001`).
- Split payments (cash/UPI/card/credit note), change calculation, keyboard shortcuts (F2 scan, F4 customer, F9 checkout).
- **8 invoice templates** (A4, A5, thermal 80 mm & 58 mm). Each store has a **laser template and a thermal template** plus a default printer. The bill screen has an **A4 / Laser | Thermal** switch, so either printer can be used at the counter for any bill.
- **Thermal printing**: the receipt prints alone on a page exactly as long as the bill, inside the printable width (72 mm on 80 mm rolls, 48 mm on 58 mm rolls), in pure black. In the browser's print dialog, choose the thermal printer, paper 80 mm (or 58 mm), margins *None*, scale 100 %. On Android, install the printer's print service (or RawBT) so Chrome can see a Bluetooth or USB thermal printer.
- **Transport / address sticker**: defaults to the transport sticker roll size in Settings → Sticker printer.
- **Address label print**: available from the invoice page and the bill-saved screen. It prints the customer's delivery address with an optional sender address, invoice no., bill amount (COD) and a note. Sizes: courier 4×6 in, 100×75 / 75×50 mm stickers, 80 mm thermal roll, A4 sheets with 4 or 8 labels, and A5. The address can be edited before printing and saved back to the customer.
- **WhatsApp**: sends the invoice PDF (the same design as the printout) without printing.

**Offers & Discounts (Manager sets → Admin approves)**
- **Discounts**: percentage, flat ₹ per piece, or **buy N get M free** (the lowest-priced pieces are free). A discount can apply to all items, chosen items (**item-wise**), **brand-wise** or category-wise, and optionally to **specific customers** only, at chosen stores, **for a set period**.
- **Gift offers**: slabs of bill value (e.g. ₹3,500 → umbrella; ₹7,000 → 2 gifts) over all, chosen, brand or category items, for a set period. **Discounted items never count** towards the gift value.
- **Promo codes** follow the same approval rule.
- **Approval**:
  - Anything a Manager creates or edits is *Waiting for admin* and does nothing on bills until the **Admin approves** it.
  - The Admin can also reject (with a reason), pause or resume.
  - An admin's own entries are approved at once.
  - Non-admins can't delete approved or paused offers.
- Each line gets the **single best discount**; discounts never stack. Customer and promo discounts never apply to gifts or bags.
- Demo data includes an approved *Tant Festive 10%* discount, an *Umbrella on ₹3,500 Jockey shopping* gift offer, an umbrella gift item (`GFT0001`) and a shopping bag (`BAG0001`).

**Returns: no cash refund**
- A return issues a **credit note** and puts the stock back. To adjust it on a later bill, the **credit note number is mandatory** and one of these is required:
  1. the **OTP** sent to the customer's registered WhatsApp; or
  2. **Manager here**: a Manager/Admin types their own login on the counter screen; or
  3. **Ask manager**: the counter sends a request, a Manager/Admin taps *Approve* from the bell in their app (phone or PC), and the counter screen unlocks by itself; or
  4. a Manager/Admin who is signed in at the counter approves directly.

  Without one of these the adjustment is refused. Each redemption records whether it was approved by OTP or by a manager (and which one). Redemption is single-use and atomic, so the same credit note cannot be used twice. Partial balance is carried forward, with validity days set by Admin.

**Expenses**
- Operators record counter expenses (tea, courier, packing, electricity…) with amount, mode, paid-to and bill no. They can edit or delete their own entries while pending.
- Manager / Admin / Accountant **clear** expenses one by one, as a selection, or all at once with *Clear all*, or reject them with a reason. Cleared expenses are locked.
- Cash expenses are deducted from **cash in hand** on Day Close, the dashboard and the e-mailed summary, with a breakdown by expense type.

**Reports**
- Dashboard, sales summary by store / operator / salesperson / payment mode, **GST report** (B2B, B2CL, B2CS, credit notes, HSN summary, document summary) with CSV export.
- **Day Close (on exit, not logout)**: each operator closes their day and the summary is e-mailed to the Admin. A nightly automatic summary is sent too.
- JSON backup download (Settings → Backup). MongoDB Atlas also provides automatic cloud backups.

## WhatsApp setup (optional)

Settings → WhatsApp: enter the **Meta WhatsApp Cloud API** phone-number ID and access token.
- For invoices outside a 24-hour customer chat, create an approved *document* template and enter its name.
- For credit-note OTPs, create an approved *authentication* template.

Until WhatsApp is configured, invoices can still be downloaded as PDF, and credit notes are approved by a Manager/Admin override.
