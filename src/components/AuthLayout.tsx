import { Logo, LotusMark } from "./Logo";
import type { ReactNode } from "react";

export function AuthLayout({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="brand-gradient relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full border border-gold-300/20" />
        <div className="absolute -bottom-32 -left-20 h-[28rem] w-[28rem] rounded-full border border-gold-300/15" />
        <Logo light />
        <div className="relative">
          <LotusMark className="mb-6 h-16 w-20 opacity-90" />
          <h2 className="font-display text-5xl font-semibold leading-[1.05] text-white">Elegance in every<br />drape, clarity in<br />every bill.</h2>
          <div className="gold-rule my-6 w-56" />
          <p className="max-w-md text-[15px] leading-relaxed text-brand-100/85">Billing, inventory, GST and multi-outlet management — crafted for Averon Sarees &amp; Ethnic Wear.</p>
        </div>
        <p className="text-xs text-brand-100/60">© {new Date().getFullYear()} Averon. All rights reserved.</p>
      </div>
      <div className="flex flex-col items-center justify-center px-5 py-10 sm:px-10">
        <div className="mb-8 lg:hidden"><Logo /></div>
        <div className="w-full max-w-md">
          <h1 className="font-display text-4xl font-semibold text-brand-800">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
