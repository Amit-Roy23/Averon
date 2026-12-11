"use client";
import { SessionProvider } from "@/components/session";
import { Shell } from "@/components/Shell";
import { ToastProvider } from "@/components/ui";
import { LotusMark } from "@/components/Logo";

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-3">
        <LotusMark className="h-14 w-16 animate-pulse" />
        <div className="font-display text-2xl text-brand-800">Averon</div>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <SessionProvider fallback={<Splash />}>
        <Shell>{children}</Shell>
      </SessionProvider>
    </ToastProvider>
  );
}
