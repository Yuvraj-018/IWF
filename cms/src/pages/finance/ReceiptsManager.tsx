import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  FileCheck2,
  Search,
  Filter,
  Download,
  Mail,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Loader2,
  FileText,
  Award,
} from "lucide-react";
import { toast } from "sonner";
import { financeApi, ReceiptItem } from "../../services/financeApi";
import { Can } from "../../components/common/Allowed";

function formatINR(val: number): string {
  if (isNaN(val) || val === 0) return "₹ 0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

export default function ReceiptsManager() {
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [taxExemption, setTaxExemption] = useState("all");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState({ total: 0, pages: 1 });

  // Action loading states
  const [downloadingNo, setDownloadingNo] = useState<string | null>(null);
  const [resendingNo, setResendingNo] = useState<string | null>(null);
  const [copiedNo, setCopiedNo] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ totalIssued: number; with80G: number; emailed: number } | null>(null);

  const fetchReceipts = async () => {
    setLoading(true);
    try {
      const res = await financeApi.getReceipts({
        search: search.trim() || undefined,
        taxExemption: taxExemption !== "all" ? taxExemption : undefined,
        page,
        limit,
      });

      if (res.success) {
        setReceipts(res.data);
        setPagination(res.pagination);
        if (res.summary) setSummary(res.summary);
      }
    } catch (err: any) {
      console.error("Failed to fetch receipts:", err.message);
      toast.error(err.message || "Failed to fetch receipts");
      setReceipts([]);
      setPagination({ total: 0, pages: 1 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReceipts();
  }, [search, taxExemption, page, limit]);

  const copyVal = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedNo(val);
    toast.success(`Copied ${val}`);
    setTimeout(() => setCopiedNo(null), 2000);
  };

  const handleDownload = async (receiptNo: string) => {
    setDownloadingNo(receiptNo);
    try {
      await financeApi.downloadReceiptPdf(receiptNo);
      toast.success(`80G Receipt #${receiptNo} PDF downloaded`);
    } catch (err: any) {
      toast.error(err.message || "Failed to download receipt");
    } finally {
      setDownloadingNo(null);
    }
  };

  const handleResend = async (receiptNo: string) => {
    setResendingNo(receiptNo);
    try {
      const res = await financeApi.resendReceiptEmail(receiptNo);
      toast.success(res.message || "Receipt re-sent successfully");
      fetchReceipts();
    } catch (err: any) {
      toast.error(err.message || "Failed to re-send receipt email");
    } finally {
      setResendingNo(null);
    }
  };

  return (
    <div className="space-y-6 max-w-[1550px] mx-auto pb-12 font-sans select-none">
      {/* ── TOP HEADER ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
            <Link to="/finance" className="hover:text-emerald-700 transition">
              Donations &amp; Finance
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-bold">Receipts &amp; Acknowledgements</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileCheck2 className="w-6 h-6 text-emerald-600" />
            <span>Receipts &amp; Acknowledgements</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Audit, re-issue, and download official Section 80G tax receipts and donor appreciation certificates.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/finance/transactions"
            className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
          >
            <span>View All Transactions</span>
          </Link>
        </div>
      </div>

      {/* ── STATS SUMMARY STRIP (counted from issued receipts) ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Receipts Issued</p>
          <h3 className="text-xl font-black text-slate-900 mt-1">{summary ? summary.totalIssued.toLocaleString("en-IN") : "—"}</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Approved donations with a receipt number</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">With 80G Tax Exemption</p>
          <h3 className="text-xl font-black text-emerald-700 mt-1">{summary ? summary.with80G.toLocaleString("en-IN") : "—"}</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Receipts marked tax-exempt</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Receipt Emails Sent</p>
          <h3 className="text-xl font-black text-blue-600 mt-1">
            {summary ? `${summary.emailed.toLocaleString("en-IN")}${summary.totalIssued ? ` (${Math.round((summary.emailed / summary.totalIssued) * 100)}%)` : ""}` : "—"}
          </h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Receipts whose PDF email was sent</p>
        </div>
      </div>

      {/* ── SEARCH & FILTER BAR ── */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Receipt #, Certificate #, Donor Name, PAN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-slate-50/50"
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <select
            value={taxExemption}
            onChange={(e) => setTaxExemption(e.target.value)}
            className="py-2 px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="all">All Certificates</option>
            <option value="true">80G Tax Exemption Claimed</option>
            <option value="false">General Contribution</option>
          </select>
        </div>
      </div>

      {/* ── RECEIPTS DATA TABLE ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-4">Certificate #</th>
                <th className="py-3 px-4">Donor Name</th>
                <th className="py-3 px-4">Issue Date</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">80G PAN</th>
                <th className="py-3 px-4 text-center">Delivery</th>
                <th className="py-3 px-4 text-center">Verification</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-emerald-600 mb-2" />
                    <p className="text-xs font-semibold">Loading official receipts...</p>
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-7 h-7 mx-auto text-slate-300 mb-2" />
                    <p className="text-sm font-bold text-slate-700">No receipts found</p>
                    <p className="text-xs text-slate-400 mt-0.5">Try searching with a different term.</p>
                  </td>
                </tr>
              ) : (
                receipts.map((rcpt) => (
                  <tr key={rcpt.receiptNo} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span>{rcpt.receiptNo}</span>
                        <button
                          onClick={() => copyVal(rcpt.receiptNo)}
                          title="Copy Receipt Number"
                          className="text-slate-400 hover:text-slate-600"
                        >
                          {copiedNo === rcpt.receiptNo ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 text-[11px]">
                      {rcpt.certificateNo || <span title="Made after the payment is successful">–</span>}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{rcpt.donorName}</div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                        {rcpt.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap text-[11px]">
                      {rcpt.issueDate}
                    </td>
                    <td className="py-3 px-4 font-black text-slate-900 text-xs">
                      {formatINR(rcpt.amount)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-800 text-[11px]">
                      {rcpt.pan || <span className="text-slate-300 font-sans font-normal">—</span>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          rcpt.deliveryStatus === "Sent"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                            : "bg-amber-50 text-amber-700 border border-amber-200/60"
                        }`}
                      >
                        {rcpt.deliveryStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200/60">
                        <ShieldCheck className="w-3 h-3 text-teal-600" />
                        <span>Verified</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleDownload(rcpt.receiptNo)}
                          disabled={downloadingNo === rcpt.receiptNo}
                          title="Download 80G PDF Receipt"
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[10px] transition cursor-pointer flex items-center gap-1"
                        >
                          {downloadingNo === rcpt.receiptNo ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden sm:inline">PDF</span>
                        </button>

                        <Can do="finance.receipt:edit">
                          <button
                            onClick={() => handleResend(rcpt.receiptNo)}
                            disabled={resendingNo === rcpt.receiptNo}
                            title="Re-send Email to Donor"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] transition cursor-pointer"
                          >
                            {resendingNo === rcpt.receiptNo ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Mail className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </Can>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div>
            Page <span className="font-bold text-slate-900">{page}</span> of{" "}
            <span className="font-bold text-slate-900">{pagination.pages}</span> ({pagination.total} receipts)
          </div>
          <div className="flex items-center gap-2">
            <button aria-label="Previous page"
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30 hover:bg-slate-50 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button aria-label="Next page"
              onClick={() => setPage(Math.min(pagination.pages, page + 1))}
              disabled={page >= pagination.pages}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30 hover:bg-slate-50 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
