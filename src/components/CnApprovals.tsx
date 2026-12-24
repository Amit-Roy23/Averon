"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { BellRing, Check, X } from "lucide-react";
import { Button, useToast, useClickOutside } from "./ui";
import { useSession } from "./session";
import { api, useApi } from "@/lib/client";
import { inr, fmtDate } from "@/lib/format";

/** Header bell for managers / admins: counter requests to adjust a credit note without the customer's OTP. */
export function CnApprovals() {
  const { can } = useSession();
  const allowed = can("cn.approve");
  const { data, mutate } = useApi<any>(allowed ? "/api/credit-notes/approval" : null, { refreshInterval: 8000, revalidateOnFocus: true });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const { toast } = useToast();
  const ref = useClickOutside(() => setOpen(false));
  const list: any[] = data?.requests || [];
  if (!allowed || !list.length) return null;
  async function decide(id: string, action: "approve" | "reject") {
    setBusy(id + action);
    try { await api(`/api/credit-notes/approval/${id}`, { body: { action } }); toast(action === "approve" ? "Approved – the counter can adjust now" : "Request rejected"); mutate(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(""); }
  }
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative flex items-center gap-1.5 rounded-xl bg-amber-100 px-2.5 py-2 text-sm font-medium text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200" aria-label="Credit note approvals">
        <BellRing className="h-4 w-4 animate-pulse" /><span className="hidden sm:inline">Approve CN</span>
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-700 px-1 text-[11px] font-bold text-white">{list.length}</span>
      </button>
      {open && (
        <div className="fixed inset-x-2 top-16 z-50 rounded-2xl border border-cream-300 bg-white p-3 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="mb-2 text-sm font-semibold">Credit note adjustment requests</div>
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
            {list.map((r) => (
              <li key={r._id} className="rounded-xl border border-cream-200 p-3 text-sm">
                <div className="flex justify-between gap-2"><b>{r.number}</b><b className="text-brand-800">{inr(r.balance)}</b></div>
                <div className="text-xs text-ink-500">{r.customerSnapshot?.name} · {r.customerSnapshot?.phone}</div>
                <div className="mt-1 text-xs text-ink-500">Asked by <b>{r.approval?.requestedByName}</b> at {r.approval?.location?.name} · {fmtDate(r.approval?.requestedAt, true)}</div>
                {r.approval?.reason && <div className="text-xs italic text-ink-500">{r.approval.reason}</div>}
                <div className="mt-2 flex gap-2">
                  <Button size="sm" className="flex-1" loading={busy === r._id + "approve"} onClick={() => decide(r._id, "approve")} icon={<Check className="h-4 w-4" />}>Approve</Button>
                  <Button size="sm" variant="outline" className="flex-1" loading={busy === r._id + "reject"} onClick={() => decide(r._id, "reject")} icon={<X className="h-4 w-4" />}>Reject</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
