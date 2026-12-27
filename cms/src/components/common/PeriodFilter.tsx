import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";

export type TrendInterval = "daily" | "weekly" | "monthly";

export interface Period {
  label: string;
  /** Inclusive local dates, YYYY-MM-DD. */
  from: string;
  to: string;
  interval: TrendInterval;
}

/** YYYY-MM-DD in the browser's own timezone (toISOString would shift the day for IST). */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fyStart(now = new Date()): number {
  return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
}

export function periodPresets(now = new Date()): Period[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const fy = fyStart(now);
  return [
    { label: "This month", from: localDate(new Date(y, m, 1)), to: localDate(new Date(y, m + 1, 0)), interval: "weekly" },
    { label: "Last 6 months", from: localDate(new Date(y, m - 5, 1)), to: localDate(new Date(y, m + 1, 0)), interval: "monthly" },
    { label: "Last 12 months", from: localDate(new Date(y, m - 11, 1)), to: localDate(new Date(y, m + 1, 0)), interval: "monthly" },
    { label: `FY ${fy}-${String(fy + 1).slice(2)} (current)`, from: `${fy}-04-01`, to: `${fy + 1}-03-31`, interval: "monthly" },
    { label: `FY ${fy - 1}-${String(fy).slice(2)}`, from: `${fy - 1}-04-01`, to: `${fy}-03-31`, interval: "monthly" },
  ];
}

export function defaultPeriod(label = "Last 6 months"): Period {
  const presets = periodPresets();
  return presets.find((p) => p.label === label) || presets[1];
}

/** Interval that keeps a custom range readable: days for a month, weeks for a quarter, else months. */
function intervalFor(from: string, to: string): TrendInterval {
  const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
  return days <= 35 ? "daily" : days <= 120 ? "weekly" : "monthly";
}

/**
 * Period picker shared by the dashboards. Every choice calls onChange, and the page reloads
 * its data for that window, so the label always matches what the numbers cover.
 */
export default function PeriodFilter({
  value,
  onChange,
  size = "sm",
  align = "right",
}: {
  value: Period;
  onChange: (p: Period) => void;
  size?: "sm" | "md";
  /** The side of the button the menu lines up with. */
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFrom(value.from);
    setTo(value.to);
  }, [value.from, value.to]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (p: Period) => {
    onChange(p);
    setOpen(false);
  };

  const pad = size === "md" ? "px-3 py-2" : "px-2.5 py-1";

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 ${pad} rounded-md border border-slate-200 text-xs text-slate-700 bg-slate-50 hover:border-[#f97316] transition cursor-pointer`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Calendar className="w-3.5 h-3.5 text-slate-400" />
        <span className="font-semibold whitespace-nowrap">{value.label}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className={`absolute ${align === "left" ? "left-0" : "right-0"} mt-1.5 w-60 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-50`} role="listbox">
          {periodPresets().map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => pick(p)}
              className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                p.label === value.label ? "bg-orange-50 text-orange-800" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {p.label}
            </button>
          ))}
          <div className="border-t border-slate-100 mt-1 pt-2 px-2 pb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Custom range</p>
            <div className="grid grid-cols-2 gap-1.5">
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="text-[11px] p-1 border border-slate-200 rounded-md" />
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="text-[11px] p-1 border border-slate-200 rounded-md" />
            </div>
            <button
              type="button"
              disabled={!from || !to || from > to}
              onClick={() => pick({ label: `${from} → ${to}`, from, to, interval: intervalFor(from, to) })}
              className="w-full mt-1.5 py-1.5 bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-50 text-white rounded-md text-xs font-bold transition cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
