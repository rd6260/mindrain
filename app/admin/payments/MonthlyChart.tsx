'use client';

import { useEffect, useRef } from 'react';

export type MonthTotal = { key: string; count: number; total: number };

const PLOT_HEIGHT = 180;

const monthName = (key: string, year: '2-digit' | 'numeric') => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year });
};

/** Round axis maximum (1 / 2 / 2.5 / 5 × 10ⁿ) so the gridlines land on readable values. */
const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find(n => n * step >= v) ?? 10) * step;
};

/** Single-series bar chart of money collected per calendar month. */
export default function MonthlyChart({ title, months, format }: {
  title: string;
  /** Consecutive months, oldest first. */
  months: MonthTotal[];
  format: (n: number) => string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Long histories scroll; start at the latest month.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [months.length]);

  const max = niceMax(Math.max(0, ...months.map(m => m.total)));
  const ticks = [max, max / 2, 0];
  const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 2 });

  return (
    <div className="bg-[#F8F7F2] border border-[#D0CEC2] rounded-2xl p-5">
      <h3 className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F] mb-4">{title}</h3>

      <div className="flex gap-2">
        <div className="relative w-12 shrink-0 mt-14 text-[11px] text-[#8B8B8B] tabular-nums" style={{ height: PLOT_HEIGHT }} aria-hidden>
          {ticks.map(t => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / max) * 100}%` }}>{compact.format(t)}</span>
          ))}
        </div>

        <div ref={scroller} className="flex-1 min-w-0 overflow-x-auto">
          {/* pt-14 leaves room for the tooltip inside the scroll area */}
          <div className="relative pt-14" style={{ minWidth: months.length * 52 }}>
            <div className="absolute inset-x-0 top-14" style={{ height: PLOT_HEIGHT }} aria-hidden>
              {ticks.map(t => (
                <div key={t} className="absolute inset-x-0 border-t border-[#E5E3D7]" style={{ bottom: `${(t / max) * 100}%` }} />
              ))}
            </div>

            <div className="relative flex">
              {months.map((m, i) => {
                const height = (m.total / max) * PLOT_HEIGHT;
                const align = i === 0 ? 'left-0' : i === months.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2';
                return (
                  <div key={m.key} tabIndex={0} className="group flex-1 min-w-0 outline-none"
                    aria-label={`${monthName(m.key, 'numeric')}: ${format(m.total)}, ${m.count} payments`}>
                    <div className="relative flex items-end justify-center rounded-t group-hover:bg-[#2C5F5F]/5 group-focus:bg-[#2C5F5F]/5" style={{ height: PLOT_HEIGHT }}>
                      <div className="w-6 rounded-t bg-[#2C5F5F] group-hover:bg-[#1A4D4D] group-focus:bg-[#1A4D4D]"
                        style={{ height: m.total > 0 ? Math.max(2, height) : 0 }} />
                      <div className={`pointer-events-none absolute z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-[#1A1A1A] px-2.5 py-1.5 text-xs text-white group-hover:block group-focus:block ${align}`}
                        style={{ bottom: height }}>
                        <span className="block font-bold">{format(m.total)}</span>
                        {monthName(m.key, 'numeric')} · {m.count} payments
                      </div>
                    </div>
                    <p className="mt-1.5 text-center text-[11px] text-[#6B6B6B] whitespace-nowrap">{monthName(m.key, '2-digit')}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-[#6B6B6B]">Show as table</summary>
        <table className="w-full mt-2">
          <tbody>
            {[...months].reverse().map(m => (
              <tr key={m.key} className="border-t border-[#E5E3D7]">
                <td className="py-1.5 text-[#1A1A1A]">{monthName(m.key, 'numeric')}</td>
                <td className="py-1.5 px-2 text-right text-[#6B6B6B]">{m.count}×</td>
                <td className="py-1.5 text-right font-semibold text-[#1A1A1A]">{format(m.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
