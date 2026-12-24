export const ROLES = ["admin", "manager", "accountant", "operator"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { admin: "Administrator", manager: "Manager", accountant: "Accountant", operator: "Billing Operator" };

export const PAYMENT_MODES = ["cash", "upi", "card", "bank", "credit_note", "other"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank Transfer", credit_note: "Credit Note", other: "Other" };

export type Permission =
  | "pos" | "sales.view" | "sales.edit" | "returns" | "products.manage" | "products.view" | "categories.manage"
  | "purchases.view" | "purchases.manage" | "suppliers.manage" | "customers.manage" | "inventory.view" | "inventory.adjust"
  | "transfers.request" | "transfers.approve" | "promos.manage" | "reports.view" | "reports.gst" | "locations.manage"
  | "users.manage" | "settings.manage" | "salespeople.manage" | "dayclose" | "expenses" | "expenses.clear" | "cn.approve" | "offers.approve";

export const PERMISSIONS: Record<Role, Permission[]> = {
  admin: ["pos", "sales.view", "sales.edit", "returns", "products.manage", "products.view", "categories.manage", "purchases.view", "purchases.manage",
    "suppliers.manage", "customers.manage", "inventory.view", "inventory.adjust", "transfers.request", "transfers.approve", "promos.manage",
    "reports.view", "reports.gst", "locations.manage", "users.manage", "settings.manage", "salespeople.manage", "dayclose", "expenses", "expenses.clear", "cn.approve", "offers.approve"],
  manager: ["pos", "sales.view", "returns", "products.manage", "products.view", "categories.manage", "purchases.view", "purchases.manage",
    "suppliers.manage", "customers.manage", "inventory.view", "inventory.adjust", "transfers.request", "transfers.approve", "promos.manage",
    "reports.view", "salespeople.manage", "dayclose", "expenses", "expenses.clear", "cn.approve"],
  accountant: ["sales.view", "products.view", "purchases.view", "purchases.manage", "suppliers.manage", "customers.manage", "inventory.view",
    "reports.view", "reports.gst", "expenses", "expenses.clear"],
  // operators: billing, returns, and new entries (products, purchases, suppliers, expenses) for their own store
  operator: ["pos", "sales.view", "returns", "products.view", "products.manage", "purchases.view", "purchases.manage", "suppliers.manage",
    "customers.manage", "inventory.view", "transfers.request", "dayclose", "expenses"],
};
export const can = (role: Role | undefined, p: Permission) => !!role && PERMISSIONS[role]?.includes(p);

export const ATTR_TYPES = ["text", "number", "select", "color"] as const;

export const EXPENSE_CATEGORIES = ["Tea / Snacks", "Transport / Courier", "Packing material", "Electricity", "Rent", "Staff salary / advance", "Repairs & maintenance", "Stationery", "Cleaning", "Other"];
