import { TrendingUp, TrendingDown } from "lucide-react";

/**
 * Change versus the previous period. `goodWhenUp` is false for things like pending payments,
 * where a rise is bad. A null delta means there was nothing to compare against.
 */
export default function DeltaBadge({ delta, goodWhenUp = true, size = "md" }: { delta: number | null | undefined; goodWhenUp?: boolean; size?: "md" | "sm" }) {
  const base = size === "sm" ? "text-[9px] px-1.5" : "text-[11px] px-2";
  if (delta === null || delta === undefined) {
    return <span className={`inline-flex items-center font-bold text-slate-500 bg-slate-100 py-0.5 rounded-full ${base}`}>New</span>;
  }
  if (delta === 0) {
    return <span className={`inline-flex items-center font-bold text-slate-500 bg-slate-100 py-0.5 rounded-full ${base}`}>0%</span>;
  }
  const up = delta > 0;
  const good = up === goodWhenUp;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold py-0.5 rounded-full ${base} ${
        good ? "text-emerald-600 bg-emerald-50" : "text-rose-600 bg-rose-50"
      }`}
    >
      <Icon className="w-3 h-3" />
      <span>
        {up ? "+" : ""}
        {delta}%
      </span>
    </span>
  );
}

