import type { ApplicationSummary } from "../../services/api";

const COLUMNS = ["Pending", "Under Review", "Shortlisted", "Contacted", "Approved", "Rejected", "Archived"];

/** Applications received for each position, by status. Click a position or a number to list them. */
export default function CareerReport({
  summary,
  onPick,
}: {
  summary: ApplicationSummary | null;
  onPick: (filter: { position?: string; status?: string }) => void;
}) {
  if (!summary?.byPosition.length) return null;
  const cell = (count: number, filter: { position?: string; status?: string }) =>
    count ? (
      <button type="button" onClick={() => onPick(filter)} className="font-bold text-slate-900 hover:text-[#c2410c] hover:underline cursor-pointer">
        {count}
      </button>
    ) : (
      <span className="text-slate-300">0</span>
    );
  return (
    <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
      <h3 className="px-4 pt-4 pb-2 text-sm font-bold text-slate-900">Applications by position</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-[11px] text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 px-4 font-bold">Position</th>
              <th className="py-2 px-3 font-bold text-right">Total</th>
              {COLUMNS.map((c) => (
                <th key={c} className="py-2 px-3 font-bold text-right whitespace-nowrap">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summary.byPosition.map((row) => (
              <tr key={row.position}>
                <td className="py-2 px-4 text-slate-800 font-semibold">{row.position}</td>
                <td className="py-2 px-3 text-right font-bold text-slate-900">{row.total}</td>
                {COLUMNS.map((c) => (
                  <td key={c} className="py-2 px-3 text-right">{cell(row.statuses[c] || 0, { position: row.position, status: c })}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50">
            <tr>
              <td className="py-2 px-4 font-bold text-slate-900">All positions</td>
              <td className="py-2 px-3 text-right font-bold text-slate-900">{summary.total}</td>
              {COLUMNS.map((c) => (
                <td key={c} className="py-2 px-3 text-right">{cell(summary.byStatus[c] || 0, { status: c })}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
