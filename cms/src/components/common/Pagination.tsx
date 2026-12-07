import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
  /** Total rows across all pages; shows "Showing 21–40 of 132" when given with limit. */
  total?: number;
  limit?: number;
  className?: string;
}

const BTN =
  "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs transition-colors";

/** Page numbers to show around the current page, with "…" gaps: 1 … 4 5 6 … 12 */
function pageWindow(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "gap")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) out.push("gap");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < pages - 1) out.push("gap");
  out.push(pages);
  return out;
}

/** Shared pager for CMS lists. Renders nothing when everything fits on one page. */
export default function Pagination({ page, pages, onPageChange, total, limit, className = "" }: PaginationProps) {
  if (pages <= 1) return null;

  const go = (p: number) => onPageChange(Math.min(pages, Math.max(1, p)));
  const from = total !== undefined && limit ? (page - 1) * limit + 1 : undefined;
  const to = total !== undefined && limit ? Math.min(total, page * limit) : undefined;

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 ${className}`}
    >
      <p className="text-xs text-slate-500 font-medium">
        {from !== undefined && to !== undefined ? (
          <>
            Showing <span className="font-bold text-slate-700">{from}</span>–
            <span className="font-bold text-slate-700">{to}</span> of{" "}
            <span className="font-bold text-slate-700">{total}</span>
          </>
        ) : (
          <>
            Page <span className="font-bold text-slate-700">{page}</span> of{" "}
            <span className="font-bold text-slate-700">{pages}</span>
          </>
        )}
      </p>

      <div className="flex items-center gap-1.5">
        <button type="button" className={BTN} disabled={page <= 1} onClick={() => go(page - 1)}>
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <div className="hidden sm:flex items-center gap-1">
          {pageWindow(page, pages).map((p, i) =>
            p === "gap" ? (
              <span key={`gap-${i}`} className="px-1 text-xs text-slate-400">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => go(p)}
                aria-current={p === page ? "page" : undefined}
                className={`min-w-8 px-2 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  p === page
                    ? "bg-[#071527] text-white border-[#071527]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {p}
              </button>
            )
          )}
        </div>
        <span className="sm:hidden text-xs text-slate-600 px-1 font-mono font-semibold">
          {page}/{pages}
        </span>
        <button type="button" className={BTN} disabled={page >= pages} onClick={() => go(page + 1)}>
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
}
