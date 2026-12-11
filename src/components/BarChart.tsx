"use client";
import { useState } from "react";
import { inr } from "@/lib/format";

/** Single-series bar chart: one hue, rounded data ends, faint grid, hover tooltip. */
export function BarChart({ data, height = 200 }: { data: { label: string; sub?: string; value: number; extra?: string }[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const grid = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="relative" style={{ height: height + 28 }}>
      <div className="absolute inset-x-0 top-0 ml-12" style={{ height }}>
        {grid.map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-cream-200" style={{ bottom: `${g * 100}%` }}>
            <span className="absolute -left-12 -translate-y-1/2 text-[10px] text-ink-400">{top * g >= 1000 ? `${Math.round((top * g) / 1000)}k` : Math.round(top * g)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {data.map((d, i) => (
            <div key={i} className="group relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)}>
              <div className="w-full max-w-[28px] rounded-t-[4px] transition-colors" style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value ? 2 : 0, background: hover === i ? "#5c0f1d" : "#a83149" }} />
              {hover === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-lift">
                  <div className="font-semibold">{inr(d.value)}</div><div className="text-white/70">{d.sub || d.label}{d.extra ? ` · ${d.extra}` : ""}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 ml-12 flex gap-[2px]">
        {data.map((d, i) => <div key={i} className="flex-1 truncate text-center text-[10px] text-ink-400">{i % 2 === data.length % 2 ? "" : d.label}</div>)}
      </div>
    </div>
  );
}
