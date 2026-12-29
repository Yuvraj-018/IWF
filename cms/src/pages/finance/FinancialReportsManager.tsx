import React, { useState, useEffect, useRef } from "react";
import {
  FileText,
  Download,
  FileSpreadsheet,
  Globe,
  CheckCircle2,
  AlertCircle,
  Filter,
  Calendar,
  Layers,
  ArrowUpRight,
  TrendingUp,
  ShieldCheck,
  Building2,
  RefreshCw,
  ExternalLink,
  Eye,
  SlidersHorizontal,
  X,
  Sparkles,
} from "lucide-react";
import { financeApi, FinanceScope, ReportFilters } from "../../services/financeApi";
import { ScopeFilters, financialYears } from "../../components/finance/FinanceFields";
import ReportView from "../../components/finance/ReportView";
import Tax80GRegister from "../../components/finance/Tax80GRegister";
import { Can } from "../../components/common/Allowed";

type ReportType =
  | "80g-register"
  | "income-source"
  | "expenditure-sector"
  | "income-vs-expenditure"
  | "budget-variance";

export default function FinancialReportsManager() {
  const [activeReport, setActiveReport] = useState<ReportType>("80g-register");
  const [selectedFy, setSelectedFy] = useState(() => financialYears(1)[0]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [scope, setScope] = useState<FinanceScope>({});
  const [loadError, setLoadError] = useState("");
  const latestLoad = useRef(0);
  // Budgets are set for a whole year and a whole work area, so that report takes only the year.
  const byDates = selectedFy === "custom" && activeReport !== "budget-variance";
  const fy = selectedFy === "custom" ? financialYears(1)[0] : selectedFy;
  const filters: ReportFilters =
    activeReport === "budget-variance" ? { fy } : { ...scope, ...(byDates && (from || to) ? { from, to } : { fy }) };
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);

  // Transparency Snapshots
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [snapshotFy, setSnapshotFy] = useState(() => {
    // Default to the last completed financial year.
    const now = new Date();
    const start = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) - 1;
    return `${start}-${String(start + 1).slice(-2)}`;
  });
  const [snapshotTitle, setSnapshotTitle] = useState("");
  const [snapshotNotes, setSnapshotNotes] = useState("");
  const [publishing, setPublishing] = useState(false);

  // Toast
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showNotification = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 4000);
  };

  useEffect(() => {
    loadActiveReport();
  }, [activeReport, JSON.stringify(filters)]);

  useEffect(() => {
    loadSnapshots();
  }, []);

  const loadActiveReport = async () => {
    if (activeReport === "80g-register") return; // Tax80GRegister loads its own
    const load = ++latestLoad.current;
    setLoading(true);
    setLoadError("");
    try {
      const res = await financeApi.getReport(activeReport, filters);
      if (load === latestLoad.current) setReportData(res.data);
    } catch (err: any) {
      if (load !== latestLoad.current) return;
      setReportData(null);
      setLoadError(err.message);
    } finally {
      if (load === latestLoad.current) setLoading(false);
    }
  };

  const loadSnapshots = async () => {
    try {
      const res = await financeApi.getTransparencySnapshots();
      if (res.success) {
        setSnapshots(res.data || []);
      }
    } catch (err) {
      console.warn("Failed to load snapshots:", err);
    }
  };

  const handleExport = async (format: "csv" | "pdf") => {
    try {
      setExporting(format);
      const blob = await financeApi.exportReport({
        reportType: activeReport,
        format,
        ...filters,
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeReport}-${filters.fy || [from, to].filter(Boolean).join("-to-")}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showNotification("success", `Report successfully exported as ${format.toUpperCase()}`);
    } catch (err: any) {
      showNotification("error", err.message || `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting(null);
    }
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setPublishing(true);
      const res = await financeApi.publishTransparencySnapshot({
        fy: snapshotFy,
        title: snapshotTitle || `Financial Summary FY ${snapshotFy}`,
        notes: snapshotNotes,
      });

      showNotification("success", res.message || "Snapshot generated as a draft. Review it, then publish.");
      setIsPublishModalOpen(false);
      setSnapshotTitle("");
      setSnapshotNotes("");
      await loadSnapshots();
    } catch (err: any) {
      showNotification("error", err.message || "Failed to publish snapshot");
    } finally {
      setPublishing(false);
    }
  };

  const handleTogglePublish = async (id: string, isPublished?: boolean) => {
    if (!isPublished && !window.confirm("Publish this snapshot on the public website? Check the figures first.")) return;
    try {
      await financeApi.toggleSnapshotPublish(id);
      showNotification("success", "Snapshot visibility updated");
      await loadSnapshots();
    } catch (err: any) {
      showNotification("error", err.message || "Failed to toggle snapshot");
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-2xl border text-sm font-medium flex items-center gap-2 animate-in fade-in slide-in-from-top-2 ${
            notification.type === "success"
              ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-200"
              : "bg-rose-950/90 border-rose-500/40 text-rose-200"
          }`}
        >
          {notification.type === "success" ? <CheckCircle2 className="w-5 h-5 text-emerald-400" /> : <AlertCircle className="w-5 h-5 text-rose-400" />}
          {notification.text}
        </div>
      )}

      {/* Top Header Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-2xs relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Statutory Accounting & Disclosure Suite</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Financial Reports & Public Transparency</h1>
            <p className="text-slate-500 text-sm max-w-2xl font-medium">
              Export 80G registers, budget variance statements, and publish audited financial snapshots to the public website without leaking confidential PII.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* The 80G register has its own downloads, which follow its filters. */}
            {activeReport !== "80g-register" && (
              <>
                {/* Export CSV */}
                <Can do="finance.report:export">
                  <button
                    onClick={() => handleExport("csv")}
                    disabled={exporting !== null}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-xl text-sm font-bold shadow-2xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>{exporting === "csv" ? "Exporting CSV..." : "Export Excel/CSV"}</span>
                  </button>
                </Can>

                {/* Export PDF */}
                <Can do="finance.report:export">
                  <button
                    onClick={() => handleExport("pdf")}
                    disabled={exporting !== null}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-xl text-sm font-bold shadow-2xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-rose-600" />
                    <span>{exporting === "pdf" ? "Rendering PDF..." : "Export PDF"}</span>
                  </button>
                </Can>
              </>
            )}

            {/* Publish Snapshot Button */}
            <Can do="finance.transparency:publish">
              <button
                onClick={() => setIsPublishModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#f97316] hover:bg-[#ea580c] text-white shadow-2xs rounded-xl text-sm font-bold shadow-md transition cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>Generate Snapshot</span>
              </button>
            </Can>
          </div>
        </div>

        {/* 5 Report Tab Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6 pt-6 border-t border-slate-100">
          {(
            [
              { id: "80g-register", label: "80G Tax Register", desc: "Certificates issued & pending" },
              { id: "income-source", label: "Income by Source", desc: "Online, offline & grants" },
              { id: "expenditure-sector", label: "Sector Spending", desc: "8 Work areas breakdown" },
              { id: "income-vs-expenditure", label: "Income vs Expense", desc: "Net surplus / deficit" },
              { id: "budget-variance", label: "Budget Variance", desc: "Allocated vs actual spend" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setReportData(null);
                setActiveReport(tab.id);
              }}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                activeReport === tab.id
                  ? "bg-emerald-50/70 border-emerald-300 text-emerald-950 shadow-2xs"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <div className="text-xs font-bold leading-tight flex items-center justify-between">
                <span className={activeReport === tab.id ? "text-emerald-900 font-bold" : "text-slate-800 font-semibold"}>{tab.label}</span>
                {activeReport === tab.id && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
              </div>
              <p className={`text-[10px] mt-1 ${activeReport === tab.id ? "text-emerald-700 font-medium" : "text-slate-500"}`}>{tab.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Main Report Container */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
        {/* Controls Bar */}
        <div className={`${activeReport === "80g-register" ? "hidden" : "flex"} p-4 border-b border-slate-100 bg-slate-50/60 flex-wrap items-center justify-between gap-4`}>
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {reportData?.reportType || "Report"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Period"
              value={selectedFy}
              onChange={(e) => setSelectedFy(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-800 font-medium"
            >
              {financialYears().map((y, n) => (
                <option key={y} value={y}>
                  FY {y}
                  {n === 0 ? " (Current)" : ""}
                </option>
              ))}
              {activeReport !== "budget-variance" && <option value="custom">Choose dates…</option>}
            </select>
            {byDates && (
              <>
                <input type="date" aria-label="From" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white" />
                <span className="text-xs text-slate-500">to</span>
                <input type="date" aria-label="To" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white" />
              </>
            )}
            {activeReport !== "budget-variance" && <ScopeFilters value={scope} onChange={setScope} />}
          </div>
        </div>

        {/* Dynamic Report Content */}
        {activeReport === "80g-register" ? (
          <div className="p-4 sm:p-6">
            <Tax80GRegister />
          </div>
        ) : loading ? (
          <div className="p-16 text-center text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-600">Preparing the report…</p>
          </div>
        ) : !reportData ? (
          <div className="p-16 text-center text-slate-400">
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-600">{loadError || "Nothing to show for this period."}</p>
          </div>
        ) : (
          <div className="p-6 space-y-6">
            <ReportView type={activeReport} data={reportData} />
          </div>
        )}
      </div>

      {/* Public Transparency Snapshots Registry */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-700 uppercase tracking-wider">
              <Globe className="w-4 h-4 text-teal-600" />
              <span>Public Website Transparency Disclosures</span>
            </div>
            <h3 className="text-base font-black text-slate-900">Published Financial Snapshots</h3>
          </div>
          <a
            href={`${import.meta.env.VITE_PUBLIC_SITE_URL || "https://iwf-89zl.vercel.app"}/financial-transparency-policy`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-emerald-700 hover:underline flex items-center gap-1 font-bold"
          >
            <span>View Public Website Transparency</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="divide-y divide-slate-100">
          {snapshots.length === 0 ? (
            <div className="py-8 text-center text-slate-400">
              <Globe className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-600">No public snapshots created yet.</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Generate a snapshot for a financial year, check the figures, then publish it.
              </p>
            </div>
          ) : (
            snapshots.map((snap) => (
              <div key={snap._id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-teal-700">{snap.snapshotNo}</span>
                    <span className="text-slate-900 font-bold">• {snap.title}</span>
                    <span className="text-slate-500 font-medium">({snap.fy})</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                    Received: ₹ {Number(snap.totalDonationsRupees).toLocaleString("en-IN")} | Spent: ₹ {Number(snap.totalExpenditureRupees).toLocaleString("en-IN")} | Committed: ₹ {Number(snap.committedRupees || 0).toLocaleString("en-IN")} | Reconciled: {snap.reconciledPercentage ?? 0}% | {snap.isPublished ? `Published by ${snap.publishedBy}` : `Generated by ${snap.generatedBy || snap.publishedBy}`}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      snap.isPublished
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {snap.isPublished ? "PUBLISHED" : "DRAFT"}
                  </span>

                  <Can do="finance.transparency:toggle">
                    <button
                      onClick={() => handleTogglePublish(snap._id, snap.isPublished)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                    >
                      {snap.isPublished ? "Unpublish" : "Publish"}
                    </button>
                  </Can>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Snapshot Publisher Modal */}
      {isPublishModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-teal-600" />
                <h3 className="text-lg font-bold text-slate-900">Generate a Financial Summary</h3>
              </div>
              <button
                onClick={() => setIsPublishModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublishSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Fiscal Year *</label>
                <select
                  value={snapshotFy}
                  onChange={(e) => setSnapshotFy(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                >
                  {financialYears().map((y, n) => (
                    <option key={y} value={y}>
                      FY {y}
                      {n === 0 ? " (Current)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Snapshot Title</label>
                <input
                  type="text"
                  placeholder={`Financial Summary FY ${snapshotFy}`}
                  value={snapshotTitle}
                  onChange={(e) => setSnapshotTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Note for visitors (optional)</label>
                <textarea
                  rows={3}
                  placeholder="For example: figures are provisional until the audit is complete."
                  value={snapshotNotes}
                  onChange={(e) => setSnapshotNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-teal-500 placeholder-slate-400"
                />
              </div>

              <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900 space-y-1">
                <p className="text-[11px] text-teal-800">
                  This makes a draft with total figures only, no donor names or personal details. Check it in the list, then press Publish to show it on the website.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPublishModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={publishing}
                  className="px-5 py-2 bg-[#f97316] hover:bg-[#ea580c] text-white shadow-2xs rounded-xl text-xs font-bold shadow-md transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {publishing ? "Preparing…" : "Make the draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
