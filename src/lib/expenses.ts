import { bad } from "./api";
import { round2 } from "./format";

/** Validate and normalise an expense entry from the form. */
export function cleanExpense(d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const amount = round2(Number(d.amount));
  if (!(amount > 0)) throw bad("Enter the expense amount");
  if (!d.location) throw bad("Select a store");
  const category = String(d.category || "").trim();
  if (!category) throw bad("Select an expense type");
  const date = d.date ? new Date(`${String(d.date).slice(0, 10)}T12:00:00`) : new Date();
  if (Number.isNaN(date.getTime())) throw bad("Invalid date");
  if (date.getTime() > Date.now() + 86400000) throw bad("Expense date cannot be in the future");
  const mode = ["cash", "upi", "card", "bank", "other"].includes(d.mode) ? d.mode : "cash";
  return {
    location: String(d.location), date, category, amount, mode,
    description: String(d.description || "").trim().slice(0, 300), paidTo: String(d.paidTo || "").trim().slice(0, 120), reference: String(d.reference || "").trim().slice(0, 80),
  };
}
