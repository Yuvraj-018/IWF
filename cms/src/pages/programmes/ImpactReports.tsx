import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import PeriodFilter, { periodPresets, type Period } from "../../components/common/PeriodFilter";
import { AllowedLink } from "../../components/common/Allowed";
import { esc, onDay, printReport, rs, table } from "../../utils/printReport";

const AREAS: Array<[string, string]> = [
  ["EDU", "Education & Learning"], ["HLT", "Healthcare & Well-being"], ["WYE", "Women & Youth Empowerment"], ["SLE", "Skills, Livelihoods & Entrepreneurship"],
  ["SJL", "Social Justice & Legal Empowerment"], ["AGR", "Agriculture & Rural Livelihoods"], ["ENV", "Environment & Sustainable Development"], ["HRR", "Humanitarian Relief & Rehabilitation"],
];
const STATUS: Record<string, string> = { approved: "Approved", submitted: "Waiting for approval", draft: "Draft", rejected: "Sent back" };

/** What the programmes did in a period: reports written by the field teams, people reached and money spent. */
export default function ImpactReports() {
  const [period, setPeriod] = useState<Period>(() => periodPresets().find((p) => p.label === "Last 12 months") || periodPresets()[0]);
  const [sector, setSector] = useState("all");
  const [status, setStatus] = useState("approved");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const filters = useCallback(() => ({ from: period.from, to: period.to, sector, status }), [period, sector, status]);
  useEffect(() => {
    let current = true;
    setLoading(true);
    api
      .getImpactReport(filters())
      .then((res) => {
        if (!current) return;
        if (res?.success) setData(res.data);
        else toast.error(res?.message || "The report could not be loaded");
      })
      .catch((e) => current && toast.error(e.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [filters]);

  const totals = data?.totals;
  const cards: Array<[string, string | number]> = totals
    ? [["Reports", totals.reports], ["Initiatives reported on", totals.initiatives], ["People reached", totals.peopleReached.toLocaleString("en-IN")], ["Money spent", rs(totals.spentRupees)]]
    : [];
  const areaName = AREAS.find(([c]) => c === sector)?.[1] || "All work areas";
  const n = (x: number) => x.toLocaleString("en-IN");

  const print = () => {
    const body = [
      `<h2>Summary</h2>${table(cards.map(([k]) => k), [cards.map(([, v]) => v)])}`,
      `<h2>Initiatives</h2>${table(["Initiative", "Work area", "Status", "Done", "Reports", "People reached", "Spent"], data.initiatives.map((i: any) => [i.title, i.sector, i.status, `${i.progressPct}%`, i.reports, n(i.peopleReached), rs(i.spentRupees)]), [3, 4, 5, 6])}`,
      `<h2>Reports</h2>`,
      ...data.rows.map(
        (r: any) =>
          `<p><b>${esc(r.initiative)}</b> <span class="muted">${esc(onDay(r.periodFrom))} to ${esc(onDay(r.periodTo))}, ${esc(STATUS[r.status])}</span></p>${table(
            ["Done", "Results", "What changed", "People reached"],
            [[r.activities, r.outputs, r.outcomes, `${n(r.peopleReached)}${r.countingMethod ? ` (${r.countingMethod})` : ""}`]]
          )}`
      ),
    ].join("");
    if (!printReport("Impact report", `${areaName}. ${onDay(period.from)} to ${onDay(period.to)}. Printed on ${onDay(new Date())}`, body)) toast.error("Allow pop-ups for the CMS to open the report.");
  };
  const field = "px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-700";
  const btn = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50";

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#071527]">Impact Reports</h2>
          <p className="text-xs text-slate-500 mt-1">What each initiative did, whom it reached and what was spent on it. Money comes from paid bills in Expenses.</p>
        </div>
        <div className="flex gap-2">
          <button disabled={!data} onClick={print} className={`${btn} bg-white border border-slate-300 text-slate-700`}><Printer className="w-3.5 h-3.5" /> Print or save as PDF</button>
          <button onClick={() => api.downloadFile(`/programmes/reports/impact?${new URLSearchParams({ ...filters(), format: "csv" })}`, "impact-report.csv").catch((e) => toast.error(e.message))} className={`${btn} bg-orange-600 text-white`}>
            <Download className="w-3.5 h-3.5" /> Download for Excel
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PeriodFilter value={period} onChange={setPeriod} align="left" />
        <select aria-label="Work area" value={sector} onChange={(e) => setSector(e.target.value)} className={field}>
          <option value="all">All work areas</option>
          {AREAS.map(([c, name]) => <option key={c} value={c}>{name}</option>)}
        </select>
        <select aria-label="Report status" value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="all">Every status</option>
        </select>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-orange-600" />}
      </div>

      {data && (
        <>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map(([k, v]) => (
              <div key={k} className="bg-white rounded-2xl border border-slate-200 p-4">
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="text-xl font-black text-[#071527] mt-1">{v}</dd>
              </div>
            ))}
          </dl>
          {totals.withoutReport > 0 && (
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
              {totals.withoutReport} active {totals.withoutReport === 1 ? "initiative has" : "initiatives have"} no such report in this period.{" "}
              <AllowedLink to="/programmes/initiatives" className="font-bold underline">Open Initiatives to add one</AllowedLink>
            </p>
          )}
          <section className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <h3 className="px-4 pt-4 text-sm font-bold text-[#071527]">Initiatives</h3>
            {data.initiatives.length ? (
              <table className="w-full text-left text-xs mt-2">
                <thead className="text-slate-500">
                  <tr>{["Initiative", "Status", "Work done", "Reports", "People reached", "Spent"].map((h, i) => <th key={h} className={`px-4 py-2 font-bold ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.initiatives.map((i: any) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2.5"><b className="text-slate-800">{i.title}</b><span className="block text-slate-500">{i.sector}</span></td>
                      <td className="px-4 py-2.5">{i.status}<span className="block text-slate-500">{i.published ? "On the website" : "Not on the website"}</span></td>
                      <td className="px-4 py-2.5 text-right">{i.progressPct}%</td>
                      <td className="px-4 py-2.5 text-right">{i.reports}</td>
                      <td className="px-4 py-2.5 text-right">{n(i.peopleReached)}{i.target > 0 && <span className="block text-slate-500">of {n(i.target)}</span>}</td>
                      <td className="px-4 py-2.5 text-right">{rs(i.spentRupees)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-6 text-xs text-slate-500">No initiative in this work area yet.</p>
            )}
          </section>
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-[#071527]">Reports</h3>
            {data.rows.map((r: any) => (
              <article key={r.id} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5">
                <p className="flex flex-wrap justify-between gap-2">
                  <b className="text-sm text-[#071527]">{r.initiative}</b>
                  <span className="text-slate-500">{onDay(r.periodFrom)} to {onDay(r.periodTo)} · {STATUS[r.status]}</span>
                </p>
                {([["Done", r.activities], ["Results", r.outputs], ["What changed", r.outcomes], ["Difficulties", r.challenges], ["Next steps", r.nextSteps]] as const).map(([k, v]) => v && <p key={k} className="whitespace-pre-line"><b>{k}:</b> {v}</p>)}
                <p className="text-slate-500">{n(r.peopleReached)} people reached{r.countingMethod ? ` (${r.countingMethod})` : ""}{r.location ? ` · ${r.location}` : ""} · By {r.submittedBy}{r.reviewedBy ? `, checked by ${r.reviewedBy}` : ""}</p>
              </article>
            ))}
            {!data.rows.length && <p className="bg-white rounded-2xl border border-slate-200 p-6 text-xs text-slate-500">No report in this period. Field teams write them in Initiatives &amp; Activities.</p>}
          </section>
        </>
      )}
    </div>
  );
}
