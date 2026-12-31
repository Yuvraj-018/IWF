import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { api, type Pagination as PageMeta } from "../../services/api";
import Pagination from "../../components/common/Pagination";
import { onDay, rs } from "../../utils/printReport";
import PatientCaseReport, { CaseState } from "./PatientCaseReport";

export const CASE_TABS = [
  ["all", "All cases"],
  ["active", "Raising funds"],
  ["completed", "Goal met"],
  ["waiting", "Waiting to close"],
  ["closed", "Closed"],
  ["removed", "Removed"],
] as const;

export function CaseTabs({ value, counts, onChange }: { value: string; counts?: Record<string, number>; onChange: (tab: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Case status">
      {CASE_TABS.map(([key, label]) => (
        <button
          key={key}
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${value === key ? "bg-[#071527] text-white border-[#071527]" : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"}`}
        >
          {label} {counts ? <span className="opacity-70">{counts[key] ?? 0}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Every patient case with its status and accounts, open, closed or removed. */
export default function PatientReports() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "all";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>();
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const opened = params.get("case");
  const show = (slug: string | null) => {
    const next = new URLSearchParams(params);
    if (slug) next.set("case", slug);
    else next.delete("case");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await api.listPatientRecords({ tab, search: query, from, to, page, limit: 20 }).catch(() => null);
    if (res?.success) {
      setRows(res.data);
      setCounts(res.counts);
      setMeta(res.pagination);
    } else toast.error(res?.message || "The cases could not be loaded");
    setLoading(false);
  }, [tab, query, from, to, page]);
  useEffect(() => {
    load();
  }, [load]);

  const download = () =>
    api
      .downloadFile(`/patients/records?${new URLSearchParams({ tab, search: query, from, to, format: "csv" })}`, "patient-cases.csv")
      .catch((e) => toast.error(e.message));
  const field = "px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-800";

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#071527]">Patient Case Reports</h2>
          <p className="text-xs text-slate-500 mt-1">Every case with its progress, documents and accounts. Closed and removed cases stay here.</p>
        </div>
        <button onClick={download} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold cursor-pointer">
          <Download className="w-3.5 h-3.5" /> Download for Excel
        </button>
      </div>
      <CaseTabs value={tab} counts={counts} onChange={(t) => { setParams({ tab: t }, { replace: true }); setPage(1); }} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input aria-label="Search cases" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, illness, hospital or case number" className={`${field} pl-8 w-72 max-w-full`} />
        </label>
        <label className="text-xs text-slate-600">Registered from <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={field} /></label>
        <label className="text-xs text-slate-600">to <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={field} /></label>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-orange-600" />}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>{["Patient", "Status", "Registered", "Needed", "Received", "Paid", "Balance"].map((h, i) => <th key={h} className={`px-4 py-3 font-bold ${i > 2 ? "text-right" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((p) => (
              <tr key={p.slug} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <button onClick={() => show(p.slug)} className="text-left font-bold text-[#c2410c] hover:underline cursor-pointer">{p.name}</button>
                  <span className="block text-slate-500">{p.verificationId} · {p.disease}</span>
                </td>
                <td className="px-4 py-3"><CaseState state={p.state} />{p.state === "Closed" && p.closing?.closedOn && <span className="block text-[11px] text-slate-500 mt-1">{onDay(p.closing.closedOn)}</span>}</td>
                <td className="px-4 py-3 whitespace-nowrap">{onDay(p.createdAt)}</td>
                {[p.neededAmount, p.money.receivedRupees, p.money.paidRupees, p.money.balanceRupees].map((n, i) => <td key={i} className="px-4 py-3 text-right whitespace-nowrap">{rs(n)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !rows.length && <p className="p-10 text-center text-xs text-slate-500">No case matches this.</p>}
      </div>
      {meta && <Pagination page={meta.page} pages={meta.pages} total={meta.total} limit={meta.limit} onPageChange={setPage} />}
      {opened && <PatientCaseReport key={opened} slug={opened} onClose={() => show(null)} onChanged={load} />}
    </div>
  );
}
