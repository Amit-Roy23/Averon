"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/client";
import { STATES } from "@/lib/states";

export default function SetupPage() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", storeName: "Averon – Barrackpore", storeCode: "AVR1", gstin: "", stateCode: "19", address: "12A, SMP Sarani, Barrackpore, Kolkata - 700120", storePhone: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { api<{ needsSetup: boolean }>("/api/setup").then((r) => !r.needsSetup && router.replace("/login")).catch((e) => setError(e.message)); }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setLoading(true);
    try { await api("/api/setup", { body: f }); router.replace("/dashboard"); }
    catch (err) { setError((err as Error).message); setLoading(false); }
  }

  return (
    <AuthLayout title="First-time setup" subtitle="Create the administrator account and your first store. You can add more stores later.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" required><Input required value={f.name} onChange={set("name")} /></Field>
          <Field label="Mobile"><Input value={f.phone} onChange={set("phone")} inputMode="tel" /></Field>
        </div>
        <Field label="Admin email" required hint="Daily summary reports will be sent here"><Input type="email" required value={f.email} onChange={set("email")} /></Field>
        <Field label="Password" required hint="At least 8 characters"><Input type="password" required minLength={8} value={f.password} onChange={set("password")} /></Field>
        <div className="gold-rule my-2" />
        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <Field label="Store name" required><Input required value={f.storeName} onChange={set("storeName")} /></Field>
          <Field label="Code" required hint="Invoice prefix"><Input required maxLength={6} value={f.storeCode} onChange={set("storeCode")} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="GSTIN"><Input value={f.gstin} onChange={set("gstin")} placeholder="19ABCDE1234F1Z5" /></Field>
          <Field label="State"><Select value={f.stateCode} onChange={set("stateCode")}>{STATES.map((s) => <option key={s.code} value={s.code}>{s.code} – {s.name}</option>)}</Select></Field>
        </div>
        <Field label="Store address"><Input value={f.address} onChange={set("address")} /></Field>
        {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>Create account &amp; start</Button>
      </form>
    </AuthLayout>
  );
}
