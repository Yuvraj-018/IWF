import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Download, Link2, Loader2, RefreshCw, Save } from "lucide-react";
import { api } from "../../services/api";
import { financeApi } from "../../services/financeApi";
import { useAuth } from "../../context/AuthContext";
import { IMPACT_FIGURES, SETTING_PAGES, aliasValue, pagesForFigure, type ImpactFigure } from "../../config/impactFigures";

/**
 * Site-wide › Impact Figures: the one place each figure is decided. Every page showing the same kind of
 * number (Home, Outcomes, Get Involved, Media Hub, Annual Reports, programme pages) reads it from here.
 * Where pages were entered separately and disagree, their values are listed so the right one is picked once.
 * The MIS section puts the figures next to the finance totals for reporting.
 */
const GROUPS: ImpactFigure["group"][] = ["Overall reach", "People reached", "Programme results"];

/** Indian financial year containing today: 1 April – 31 March. */
function currentFY() {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    from: `${startYear}-04-01`,
    to: now.toISOString().split("T")[0],
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
  };
}

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;

export default function ImpactFigures() {
  const { can } = useAuth();
  const canEdit = can("cms.settings:edit");
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [finance, setFinance] = useState<any | null>(null);
  const [financeError, setFinanceError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const fy = useMemo(currentFY, []);

  const load = async () => {
    setLoading(true);
    try {
      const res: any = await api.getSettings({ force: true });
      const data = res?.data || {};
      setSettings(data);
      setValues(Object.fromEntries(IMPACT_FIGURES.map((f) => [f.id, String(data.impact_figures?.[f.id] ?? "")])));
    } finally {
      setLoading(false);
    }
    if (!can("finance.dashboard:view")) return setFinanceError(true);
    financeApi
      .getFinancialDashboardOverview({ from: fy.from, to: fy.to, interval: "monthly" })
      .then((r) => (r?.success ? setFinance(r.data) : setFinanceError(true)))
      .catch(() => setFinanceError(true));
  };

  useEffect(() => {
    void load();
  }, []);

  /** Values the pages hold for a figure (before linking), grouped: "5,000+" → ["Home", "Get Involved"]. */
  const pageValues = (fig: ImpactFigure) => {
    const byValue = new Map<string, string[]>();
    for (const alias of fig.aliases) {
      const v = aliasValue(settings, alias);
      if (!v) continue;
      const page = SETTING_PAGES[alias.split(".")[0]] || alias.split(".")[0];
      byValue.set(v, [...new Set([...(byValue.get(v) || []), page])]);
    }
    return [...byValue.entries()];
  };

  const conflicts = IMPACT_FIGURES.filter((f) => !values[f.id]?.trim() && pageValues(f).length > 1).length;
  const dirty = IMPACT_FIGURES.some((f) => (values[f.id] || "") !== String(settings.impact_figures?.[f.id] ?? ""));

  const save = async () => {
    setSaving(true);
    try {
      const clean = Object.fromEntries(IMPACT_FIGURES.map((f) => [f.id, (values[f.id] || "").trim()]));
      const res = await api.updateSetting("impact_figures", { ...(settings.impact_figures || {}), ...clean });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Impact figures saved. Every linked page shows them within a few minutes.");
      setSettings((s) => ({ ...s, impact_figures: { ...(s.impact_figures || {}), ...clean } }));
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const downloadMis = () => {
    const rows: string[][] = [["Section", "Item", "Value"]];
    for (const g of GROUPS) {
      for (const f of IMPACT_FIGURES.filter((x) => x.group === g)) rows.push([g, f.label, values[f.id] || ""]);
    }
    if (finance) {
      rows.push(["Finance " + fy.label, "Donations received", String(finance.kpis?.totalDonations?.amount ?? "")]);
      rows.push(["Finance " + fy.label, "Expenses", String(finance.expenseSummary?.totalExpenses ?? "")]);
      for (const c of finance.donationsByCategory?.categories || []) {
        rows.push(["Donations by work area " + fy.label, c.name, String(c.amount)]);
      }
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `ISLAH-MIS-${fy.label.replace(/\s+/g, "")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 p-8">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading impact figures…
      </div>
    );
  }

  const livesNumber = Number(String(values.livesTouched || "").replace(/[^0-9]/g, "")) || 0;
  const donations = finance?.kpis?.totalDonations?.amount || 0;
  const expenses = finance?.expenseSummary?.totalExpenses || 0;

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#071527]">Impact Figures</h1>
          <p className="text-xs text-slate-500 mt-1 max-w-3xl">
            Each figure is decided here once and shown the same on every page that uses it. Editing a linked number
            on any page editor changes it here too.
          </p>
        </div>
        <button type="button" onClick={load} className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {conflicts > 0 && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <b>{conflicts} figure{conflicts > 1 ? "s" : ""}</b> currently show different values on different pages. Pick the
            correct value below (or type it) and save; every page will then show the same number.
          </span>
        </div>
      )}

      {GROUPS.map((g) => (
        <section key={g} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-[#071527]">{g}</h2>
          <div className="divide-y divide-slate-100">
            {IMPACT_FIGURES.filter((f) => f.group === g).map((f) => {
              const pv = pageValues(f);
              const live = f.liveKey ? settings.live_counts?.[f.liveKey] : undefined;
              const current = values[f.id] || "";
              return (
                <div key={f.id} className="py-3 grid grid-cols-1 md:grid-cols-[220px_180px_1fr] gap-3 items-start">
                  <div>
                    <p className="text-xs font-bold text-slate-800">{f.label}</p>
                    <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                      <Link2 className="w-3 h-3" />
                      {pagesForFigure(f).length ? `Shown on ${pagesForFigure(f).join(", ")}` : "Shown on its programme page"}
                    </p>
                  </div>
                  <input
                    value={current}
                    disabled={!canEdit}
                    onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
                    placeholder="Not set"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {pv.length > 1 && !current && <span className="font-bold text-amber-700">Pages differ:</span>}
                    {pv.map(([val, pages]) => (
                      <button
                        key={val}
                        type="button"
                        disabled={!canEdit}
                        title="Use this value everywhere"
                        onClick={() => setValues((v) => ({ ...v, [f.id]: val }))}
                        className={`px-2 py-1 rounded-lg border cursor-pointer ${
                          val === current ? "bg-emerald-50 border-emerald-300 text-emerald-800" : "bg-slate-50 border-slate-200 text-slate-700 hover:border-[#f97316]"
                        }`}
                      >
                        <b>{val}</b> <span className="text-slate-500">({pages.join(", ")})</span>
                      </button>
                    ))}
                    {live !== undefined && (
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setValues((v) => ({ ...v, [f.id]: String(live) }))}
                        className="px-2 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 cursor-pointer"
                        title="Counted from the database"
                      >
                        Live count: <b>{live}</b>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="px-5 py-2.5 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save figures
          </button>
        </div>
      )}

      {/* MIS: figures next to the finance totals */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#071527]">Reporting (MIS) — {fy.label}</h2>
            <p className="text-[11px] text-slate-500">Impact figures with the finance totals from the Finance dashboard, for reports.</p>
          </div>
          <button type="button" onClick={downloadMis} className="px-3 py-2 rounded-lg bg-[#071527] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download MIS (CSV)
          </button>
        </div>
        {financeError && !finance ? (
          <p className="text-xs text-slate-500">Finance totals need Finance dashboard access. The CSV will contain the impact figures only.</p>
        ) : !finance ? (
          <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading finance totals…</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
              <p className="text-[10px] font-bold text-emerald-700 uppercase">Donations received</p>
              <p className="text-lg font-black text-emerald-900">{inr(donations)}</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-100">
              <p className="text-[10px] font-bold text-rose-700 uppercase">Spent (approved expenses)</p>
              <p className="text-lg font-black text-rose-900">{inr(expenses)}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[10px] font-bold text-slate-600 uppercase">Lives touched</p>
              <p className="text-lg font-black text-slate-900">{values.livesTouched || "—"}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[10px] font-bold text-slate-600 uppercase">Spend per life touched</p>
              <p className="text-lg font-black text-slate-900">{livesNumber && expenses ? inr(expenses / livesNumber) : "—"}</p>
            </div>
            {(finance.donationsByCategory?.categories || []).length > 0 && (
              <div className="col-span-2 md:col-span-4">
                <p className="text-[11px] font-bold text-slate-600 mb-1.5">Donations by work area</p>
                <div className="flex flex-wrap gap-2">
                  {finance.donationsByCategory.categories.map((c: any) => (
                    <span key={c.code} className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                      {c.name}: <b>{inr(c.amount)}</b>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
