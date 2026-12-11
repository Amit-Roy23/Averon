"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, LogIn, KeyRound } from "lucide-react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client";

type DemoUser = { role: string; label: string; email: string; password: string };

function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [demo, setDemo] = useState<DemoUser[]>([]);

  useEffect(() => {
    api<{ users: DemoUser[] }>("/api/auth/demo").then((r) => setDemo(r.users || [])).catch(() => {});
  }, []);

  async function signIn(em: string, pw: string) {
    setError(""); setLoading(true);
    try {
      const r = await api<{ role: string }>("/api/auth/login", { body: { email: em, password: pw } });
      const next = sp.get("next");
      router.replace(next && next.startsWith("/") ? next : r.role === "operator" ? "/pos" : "/dashboard");
      router.refresh();
    } catch (err) { setError((err as Error).message); setLoading(false); }
  }
  function submit(e: React.FormEvent) { e.preventDefault(); signIn(email, password); }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@averon.in" autoFocus /></Field>
      <Field label="Password">
        <div className="relative">
          <Input type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-11" />
          <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-ink-400 hover:bg-cream-200" aria-label="Show password">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </Field>
      {error && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <Button type="submit" size="lg" className="w-full" loading={loading} icon={<LogIn className="h-4 w-4" />}>Sign in</Button>
      <p className="pt-2 text-center text-xs text-ink-500">Forgot your password? Ask the administrator to reset it.</p>
      {demo.length > 0 && (
        <div className="rounded-2xl border border-dashed border-gold-300 bg-gold-50/60 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-700"><KeyRound className="h-3.5 w-3.5" />Demo logins · tap to sign in</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {demo.map((u) => (
              <button key={u.email} type="button" disabled={loading} onClick={() => { setEmail(u.email); setPassword(u.password); signIn(u.email, u.password); }}
                className="rounded-xl border border-cream-300 bg-white px-3 py-2 text-left transition hover:border-brand-300 hover:bg-brand-50 disabled:opacity-60">
                <div className="text-sm font-semibold text-brand-800">{u.label}</div>
                <div className="truncate text-xs text-ink-500">{u.email}</div>
                <div className="text-xs text-ink-500">Password: <span className="font-mono text-ink-700">{u.password}</span></div>
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue to Averon Billing">
      <Suspense><LoginForm /></Suspense>
    </AuthLayout>
  );
}
