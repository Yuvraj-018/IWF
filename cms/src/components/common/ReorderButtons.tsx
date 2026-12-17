import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";

/** Returns a copy of `list` with item `from` moved by `delta` places (no change at the ends). */
export function moveItem<T>(list: T[], from: number, delta: number): T[] {
  const to = from + delta;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Move buttons for an item in an ordered list.
 * - layout "vertical" (rows): up / down
 * - layout "grid" (cards): left / right (one place) and up / down (one row of `columns`)
 */
export default function ReorderButtons({
  index,
  count,
  onMove,
  layout = "vertical",
  columns = 3,
  disabled,
  size = "sm",
}: {
  index: number;
  count: number;
  onMove: (delta: number) => void;
  layout?: "vertical" | "grid";
  columns?: number;
  disabled?: boolean;
  size?: "sm" | "xs";
}) {
  const icon = size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5";
  const btn =
    "p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent";
  const first = index <= 0;
  const last = index >= count - 1;

  if (layout === "grid") {
    return (
      <div className="flex items-center gap-0.5" aria-label="Change order">
        <button type="button" className={btn} title="Move left" disabled={disabled || first} onClick={() => onMove(-1)}>
          <ArrowLeft className={icon} />
        </button>
        <button type="button" className={btn} title="Move right" disabled={disabled || last} onClick={() => onMove(1)}>
          <ArrowRight className={icon} />
        </button>
        <button
          type="button"
          className={btn}
          title="Move up a row"
          disabled={disabled || index - columns < 0}
          onClick={() => onMove(-columns)}
        >
          <ArrowUp className={icon} />
        </button>
        <button
          type="button"
          className={btn}
          title="Move down a row"
          disabled={disabled || index + columns > count - 1}
          onClick={() => onMove(columns)}
        >
          <ArrowDown className={icon} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-0.5" aria-label="Change order">
      <button type="button" className={btn} title="Move up" disabled={disabled || first} onClick={() => onMove(-1)}>
        <ArrowUp className={icon} />
      </button>
      <button type="button" className={btn} title="Move down" disabled={disabled || last} onClick={() => onMove(1)}>
        <ArrowDown className={icon} />
      </button>
    </div>
  );
}
