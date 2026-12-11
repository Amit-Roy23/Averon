import { clsx } from "clsx";

export function LotusMark({ className, flat }: { className?: string; flat?: boolean }) {
  // flat = solid colours (no gradient ids), safe for printing copies of the mark
  const gold = flat ? "#c9a24a" : "url(#lg-gold)";
  const red = flat ? "#7a1430" : "url(#lg-red)";
  return (
    <svg viewBox="0 0 48 40" className={className} aria-hidden>
      {!flat && <defs>
        <linearGradient id="lg-gold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f0d78f" /><stop offset="1" stopColor="#b88f34" /></linearGradient>
        <linearGradient id="lg-red" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#a83149" /><stop offset="1" stopColor="#5c0f1d" /></linearGradient>
      </defs>}
      <circle cx="24" cy="3" r="2" fill={gold} />
      <path d="M24 7c4.5 5.5 6.5 10.5 6.5 15S28 30 24 33c-4-3-6.5-6.5-6.5-11S19.5 12.5 24 7z" fill={red} />
      <path d="M6 18c7.5-.5 13 3 16 9 .8 1.7 1.4 3.7 2 6-6 .3-11-1.8-14.5-5.5C7.4 25.3 6.3 22 6 18z" fill={gold} />
      <path d="M42 18c-7.5-.5-13 3-16 9-.8 1.7-1.4 3.7-2 6 6 .3 11-1.8 14.5-5.5 2.1-2.2 3.2-5.5 3.5-9.5z" fill={gold} />
      <path d="M12 12c4.5 1 8 4.5 9.5 9.5M36 12c-4.5 1-8 4.5-9.5 9.5" stroke={red} strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ light, className, compact }: { light?: boolean; className?: string; compact?: boolean }) {
  return (
    <div className={clsx("flex items-center gap-2.5", className)}>
      <LotusMark className="h-9 w-10 shrink-0" />
      {!compact && (
        <div className="leading-none">
          <div className={clsx("font-display text-[26px] font-semibold tracking-wide", light ? "text-white" : "text-brand-800")}>Averon</div>
          <div className={clsx("mt-0.5 text-[9px] font-medium uppercase tracking-[0.28em]", light ? "text-gold-200" : "text-gold-600")}>Sarees &amp; Ethnic Wear</div>
        </div>
      )}
    </div>
  );
}
