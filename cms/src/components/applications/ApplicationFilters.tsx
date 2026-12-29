import { useEffect, useState } from "react";
import { FileSpreadsheet, Loader2, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { api, type ApplicationFilters as Filters, type ApplicationSummary } from "../../services/api";
import { saveBlob } from "../../services/saveBlob";
import { languageName } from "../../config/languages";
import { localDate } from "../common/PeriodFilter";

const STATUSES = ["Pending", "Under Review", "Shortlisted", "Approved", "Contacted", "Rejected"];
const field = "px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 outline-none focus:border-[#f97316] max-w-56";

/** Filters for a list of applications, and the download of exactly what they match. */
export default function ApplicationFilters({
  type,
  value,
  onChange,
  summary,
  withArchived,
}: {
  /** Undefined: all types. */
  type?: string;
  value: Filters;
  onChange: (next: Filters) => void;
  summary: ApplicationSummary | null;
  /** Offer "Archived" as a status, where there is no Archived tab beside the list. */
  withArchived?: boolean;
}) {
  const [typed, setTyped] = useState(value.search || "");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });

  useEffect(() => {
    if (typed.trim() === (value.search || "")) return;
    const t = setTimeout(() => set({ search: typed.trim() || undefined }), 350);
    return () => clearTimeout(t);
  }, [typed]);

  const active = Object.values(value).some(Boolean);
  const statuses = withArchived ? [...STATUSES, "Archived"] : STATUSES;
  // The number the download will hold: the summary counts every status for the other filters.
  const matching = summary
    ? value.status
      ? summary.byStatus[value.status] || 0
      : summary.total - (summary.byStatus.Archived || 0)
    : undefined;

  const download = async () => {
    setBusy(true);
    try {
      const blob = await api.exportApplications({ ...value, type, ...(value.status ? {} : { archived: false }) });
      const name = [type || "all", "applications", value.status, value.position].filter(Boolean).join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      saveBlob(blob, `${name}-${localDate(new Date())}.csv`);
    } catch (err: any) {
      toast.error(err.message || "Could not download the file");
    } finally {
      setBusy(false);
    }
  };

  const select = (label: string, key: "position" | "qualification" | "experience" | "state" | "language", options: string[] = [], show = (o: string) => o) =>
    options.length > 0 && (
      <select aria-label={label} value={value[key] || ""} onChange={(e) => set({ [key]: e.target.value || undefined })} className={field}>
        <option value="">{label}: all</option>
        {options.map((o) => (
          <option key={o} value={o}>{show(o)}</option>
        ))}
      </select>
    );

  return (
    <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-48">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Name, email, phone or application ID"
            aria-label="Search applications"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 outline-none focus:border-[#f97316]"
          />
        </label>
        <button
          type="button"
          onClick={download}
          disabled={busy || matching === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#071527] hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
          Download Excel (CSV){matching !== undefined && ` (${matching})`}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Status" value={value.status || ""} onChange={(e) => set({ status: e.target.value || undefined })} className={field}>
          <option value="">Status: all</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s}{summary ? ` (${summary.byStatus[s] || 0})` : ""}
            </option>
          ))}
        </select>
        {type === "career" && select("Position", "position", summary?.options.positions)}
        {type === "career" && select("Qualification", "qualification", summary?.options.qualifications)}
        {type === "career" && select("Experience", "experience", summary?.options.experiences)}
        {select("State", "state", summary?.options.states)}
        {select("Language", "language", (summary?.options.languages || []).length > 1 ? summary?.options.languages : [], languageName)}
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          From
          <input type="date" value={value.from || ""} max={value.to} onChange={(e) => set({ from: e.target.value || undefined })} className={field} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          To
          <input type="date" value={value.to || ""} min={value.from} onChange={(e) => set({ to: e.target.value || undefined })} className={field} />
        </label>
        {active && (
          <button
            type="button"
            onClick={() => {
              setTyped("");
              onChange({});
            }}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#c2410c] hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
