import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Layers,
  Search,
  Filter,
  Download,
  PlusCircle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  FileCheck2,
  FileText,
  Mail,
  Building2,
  Calendar,
  CreditCard,
  User,
  ShieldCheck,
  RotateCcw,
  RefreshCw,
  Copy,
  Check,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import EnglishTranslation from "../../components/common/EnglishTranslation";
import { useAuth } from "../../context/AuthContext";
import { AnswerList, FileLinks, answerRows } from "../../components/common/FormAnswers";
import {
  financeApi,
  TransactionItem,
  TransactionFilterParams,
} from "../../services/financeApi";
import { Can } from "../../components/common/Allowed";

function formatINR(val: number): string {
  if (isNaN(val) || val === 0) return "₹ 0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
}

// Sector Label Map
const WORK_AREA_NAMES: Record<string, string> = {
  EDU: "Education & Learning",
  HLT: "Healthcare & Well-being",
  SLE: "Livelihoods & Enterprise",
  WYE: "Women & Youth Empowerment",
  SJL: "Social Justice & Legal",
  AGR: "Agriculture & Food",
  ENV: "Environment & Climate",
  HRR: "Humanitarian Relief",
};

const when = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

/** Only what the record says; nothing is shown as done before it is. */
function donationSteps(tx: TransactionItem): Array<{ title: string; note?: string; done: boolean }> {
  const paid = tx.paymentStatus !== "Pending" && tx.paymentStatus !== "Failed";
  const reference = tx.razorpayPaymentId || tx.transactionId;
  const steps = [
    { title: tx.submittedBy ? "Entered by staff" : "Donation started", note: [when(tx.createdAt), tx.submittedBy].filter(Boolean).join(" · "), done: true },
    {
      title: paid ? "Payment received" : tx.paymentStatus === "Failed" ? "Payment failed" : "Waiting for payment",
      note: reference ? `Reference: ${reference}` : undefined,
      done: paid,
    },
  ];
  if (tx.approvalStatus) {
    const titles = { submitted: "Waiting for approval", approved: "Approved", rejected: "Rejected" };
    steps.push({
      title: titles[tx.approvalStatus],
      note: [when(tx.approval?.at), tx.approval?.by, tx.approval?.comments].filter(Boolean).join(" · "),
      done: tx.approvalStatus === "approved",
    });
  }
  const refunded = /refunded/i.test(tx.paymentStatus);
  if (refunded) steps.push({ title: tx.paymentStatus as string, note: undefined, done: true });
  steps.push({
    title: tx.receiptEmailSentAt ? "Receipt emailed" : "No receipt email recorded yet",
    note: [tx.receiptNo, when(tx.receiptEmailSentAt)].filter(Boolean).join(" · "),
    done: Boolean(tx.receiptEmailSentAt),
  });
  if (tx.taxExemption) {
    const issued = tx.certificate80G;
    steps.push({
      title: issued ? "80G certificate issued" : "80G certificate pending",
      note: issued ? [issued.number, issued.issuedOn && new Date(issued.issuedOn).toLocaleDateString("en-IN")].filter(Boolean).join(" · ") : undefined,
      done: Boolean(issued),
    });
  }
  return steps;
}

/** Everything else the donor filled in on the form, with the files. */
function DonationFormDetails({ tx }: { tx: TransactionItem }) {
  const { can } = useAuth();
  const meta = tx.metadata || {};
  const choice = meta.recognition || (tx.isPublicConsent ? "public" : "private");
  const rows = [
    ...answerRows({ address: tx.address, pincode: tx.pincode, recognition: choice, notes: tx.notes }),
    ...answerRows(meta, ["recognition", "fullName", "address"]),
  ];
  const files = [
    { label: "PAN card", url: tx.panFileUrl },
    { label: "Donor photo", url: tx.donorPhotoUrl },
    { label: "Organisation logo", url: meta.orgLogoUrl },
    ...(tx.evidenceUrls || []).map((url, i) => ({ label: `Payment proof ${i + 1}`, url })),
  ].filter((f) => f.url);
  if (!rows.length && !files.length) return null;
  return (
    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">From the donation form</h4>
      <AnswerList rows={rows} />
      <FileLinks files={files} />
      <EnglishTranslation key={tx._id} kind="donation" id={tx._id} language={meta.preferredLanguage} typed={meta.typed} saved={tx.englishTranslation} canEdit={can("finance.donation:edit")} />
    </div>
  );
}

export default function TransactionsManager() {
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalAmount: 0,
    successCount: 0,
    pendingCount: 0,
    failedCount: 0,
  });

  // Filter states
  const [search, setSearch] = useState("");
  const [paymentMode, setPaymentMode] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [workAreaId, setWorkAreaId] = useState("all");
  const [taxExemption, setTaxExemption] = useState("all");
  const [fy, setFy] = useState("all");

  // Pagination states
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState({ total: 0, pages: 1 });

  // Detail Drawer state
  const [selectedTx, setSelectedTx] = useState<TransactionItem | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Manual Donation Modal
  const [isRecordDonationOpen, setIsRecordDonationOpen] = useState(false);

  // Load Transactions
  const fetchTransactions = async () => {
    setLoading(true);
    try {
      const res = await financeApi.getTransactions({
        search: search.trim() || undefined,
        paymentMode: paymentMode !== "all" ? paymentMode : undefined,
        paymentStatus: paymentStatus !== "all" ? paymentStatus : undefined,
        workAreaId: workAreaId !== "all" ? workAreaId : undefined,
        taxExemption: taxExemption !== "all" ? taxExemption : undefined,
        fy: fy !== "all" ? fy : undefined,
        page,
        limit,
      });

      if (res.success) {
        setTransactions(res.data);
        if (res.stats) {
          setStats(res.stats);
        }
        setPagination(res.pagination);
      }
    } catch (err: any) {
      console.error("Transactions query failed:", err.message);
      toast.error(err.message || "Failed to load transactions");
      setTransactions([]);
      setPagination({ total: 0, pages: 1 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [search, paymentMode, paymentStatus, workAreaId, taxExemption, fy, page, limit]);

  // Copy receipt number to clipboard
  const copyReceiptNo = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedReceipt(true);
    toast.success(`Copied ${val} to clipboard`);
    setTimeout(() => setCopiedReceipt(false), 2000);
  };

  // Download PDF handler
  const handleDownloadPdf = async (receiptNo: string) => {
    setIsDownloading(true);
    try {
      await financeApi.downloadReceiptPdf(receiptNo);
      toast.success(`Receipt #${receiptNo} PDF downloaded successfully`);
    } catch (err: any) {
      toast.error(err.message || "Failed to download receipt PDF");
    } finally {
      setIsDownloading(false);
    }
  };

  // Resend Email handler
  const handleResendEmail = async (receiptNo: string) => {
    setIsResending(true);
    try {
      const res = await financeApi.resendReceiptEmail(receiptNo);
      toast.success(res.message || `Receipt #${receiptNo} re-sent successfully`);
    } catch (err: any) {
      toast.error(err.message || "Failed to re-send receipt email");
    } finally {
      setIsResending(false);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setPaymentMode("all");
    setPaymentStatus("all");
    setWorkAreaId("all");
    setTaxExemption("all");
    setFy("all");
    setPage(1);
  };

  return (
    <div className="space-y-6 max-w-[1550px] mx-auto pb-12 font-sans select-none">
      {/* ── TOP HEADER & ACTIONS ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
            <Link to="/finance" className="hover:text-emerald-700 transition">
              Donations &amp; Finance
            </Link>
            <span>/</span>
            <span className="text-slate-800 font-bold">Transactions Register</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-emerald-600" />
            <span>Transactions Register</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time audit log of digital gateway captures, direct bank transfers, and manual income receipts.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Can do="finance.donation:create">
            <button
              onClick={() => setIsRecordDonationOpen(true)}
              className="px-4 py-2 bg-[#f97316] hover:bg-[#ea580c] text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Record Offline Donation</span>
            </button>
          </Can>
        </div>
      </div>

      {/* ── KPI STATS STRIP ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Total Volume (FY)</p>
          <h3 className="text-xl font-black text-slate-900 mt-1">{formatINR(stats.totalAmount)}</h3>
          <p className="text-[10px] text-emerald-600 font-bold mt-0.5">Dual-entry verified</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Successful Transactions</p>
          <h3 className="text-xl font-black text-emerald-700 mt-1">{stats.successCount}</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Receipts &amp; certificates issued</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Pending Captures</p>
          <h3 className="text-xl font-black text-amber-600 mt-1">{stats.pendingCount}</h3>
          <p className="text-[10px] text-amber-700/80 mt-0.5">Awaiting gateway/bank match</p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Failed / Refunded</p>
          <h3 className="text-xl font-black text-slate-700 mt-1">{stats.failedCount}</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Handled via reversal ledger</p>
        </div>
      </div>

      {/* ── COMPREHENSIVE FILTER BAR ── */}
      <div className="bg-white rounded-2xl p-4 md:p-5 border border-slate-200/90 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Filter className="w-4 h-4 text-emerald-600" />
            <span>Filter Transactions</span>
          </div>
          {(search || paymentMode !== "all" || paymentStatus !== "all" || workAreaId !== "all" || taxExemption !== "all") && (
            <button
              onClick={clearFilters}
              className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3">
          {/* Global Search */}
          <div className="relative md:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Name, Email, PAN, Receipt #, Ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 bg-slate-50/50"
            />
          </div>

          {/* FY Filter */}
          <div>
            <select
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">All Financial Years</option>
              <option value="2026-27">FY 2026-27 (Current)</option>
              <option value="2025-26">FY 2025-26</option>
              <option value="2024-25">FY 2024-25</option>
            </select>
          </div>

          {/* Payment Method */}
          <div>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">All Payment Modes</option>
              <option value="UPI">Direct UPI</option>
              <option value="Razorpay">Razorpay Gateway</option>
              <option value="Bank Transfer">Bank Transfer (NEFT)</option>
              <option value="Cheque">Cheque</option>
              <option value="Cash">Cash</option>
            </select>
          </div>

          {/* Payment Status */}
          <div>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">All Statuses</option>
              <option value="Success">Success</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Refunded">Refunded</option>
            </select>
          </div>

          {/* Work Area Cause */}
          <div>
            <select
              value={workAreaId}
              onChange={(e) => setWorkAreaId(e.target.value)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="all">All Master Sectors</option>
              <option value="EDU">Education (EDU)</option>
              <option value="HLT">Healthcare (HLT)</option>
              <option value="SLE">Livelihoods (SLE)</option>
              <option value="WYE">Women &amp; Youth (WYE)</option>
              <option value="ENV">Environment (ENV)</option>
              <option value="SJL">Social Justice (SJL)</option>
              <option value="AGR">Agriculture (AGR)</option>
              <option value="HRR">Humanitarian (HRR)</option>
            </select>
          </div>
        </div>
      </div>

      {/* ── TRANSACTIONS DATA TABLE ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-4">Donor Name</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Payment Method</th>
                <th className="py-3 px-4">Sector / Cause</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-emerald-600 mb-2" />
                    <p className="text-xs font-semibold">Loading verified transactions...</p>
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-7 h-7 mx-auto text-slate-300 mb-2" />
                    <p className="text-sm font-bold text-slate-700">No transactions match your criteria</p>
                    <p className="text-xs text-slate-400 mt-0.5">Try clearing or adjusting search filters.</p>
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx._id}
                    className="hover:bg-slate-50/80 transition cursor-pointer"
                    onClick={() => setSelectedTx(tx)}
                  >
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-medium text-[11px]">
                      {new Date(tx.createdAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 text-[11px]">
                      <span className="inline-flex items-center gap-1">
                        <span>{tx.receiptNo}</span>
                        {tx.taxExemption && (
                          <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1 py-0.2 rounded font-sans font-bold">
                            80G
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{tx.donorName}</div>
                      <div className="text-[10px] text-slate-400 font-medium">
                        {tx.donorType || "Individual"} • {tx.city || "India"}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-black text-slate-900 text-xs">
                      {formatINR(tx.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 font-medium">
                        {tx.paymentMode.toLowerCase().includes("upi") ? (
                          <span className="w-2 h-2 rounded-full bg-cyan-500" />
                        ) : tx.paymentMode.toLowerCase().includes("razor") ? (
                          <span className="w-2 h-2 rounded-full bg-blue-600" />
                        ) : tx.paymentMode.toLowerCase().includes("bank") ? (
                          <span className="w-2 h-2 rounded-full bg-indigo-600" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        )}
                        <span>{tx.paymentMode}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800 text-[11px]">
                        {WORK_AREA_NAMES[tx.workAreaId] || tx.workAreaId}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[160px]">
                        {tx.financialType}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          tx.paymentStatus === "Success"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                            : tx.paymentStatus === "Pending"
                            ? "bg-amber-50 text-amber-700 border border-amber-200/60"
                            : "bg-rose-50 text-rose-700 border border-rose-200/60"
                        }`}
                      >
                        {tx.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedTx(tx)}
                          title="View Audit Trail"
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] transition cursor-pointer"
                        >
                          View Audit
                        </button>
                        <button
                          onClick={() => handleDownloadPdf(tx.receiptNo)}
                          title="Download 80G Receipt PDF"
                          className="p-1 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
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
            Showing Page <span className="font-bold text-slate-900">{page}</span> of{" "}
            <span className="font-bold text-slate-900">{pagination.pages}</span> ({pagination.total} records)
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

      {/* ── SLIDE-OVER TRANSACTION AUDIT DRAWER ── */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl p-6 overflow-y-auto border-l border-slate-200 space-y-6 animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Transaction Audit Trail
                </span>
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2 mt-0.5">
                  <span>{selectedTx.receiptNo}</span>
                  <button
                    onClick={() => copyReceiptNo(selectedTx.receiptNo)}
                    title="Copy Receipt Number"
                    className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  >
                    {copiedReceipt ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </h3>
              </div>
              <button
                onClick={() => setSelectedTx(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Amount & Status Hero Card */}
            <div className="rounded-2xl p-4 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-blue-500/10 border border-emerald-500/20 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Amount Received</p>
                <h2 className="text-2xl font-black text-slate-900 mt-0.5">{formatINR(selectedTx.amount)}</h2>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                  {(selectedTx.amount * 100).toLocaleString("en-IN")} paise
                </p>
              </div>
              <div className="text-right">
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                    selectedTx.paymentStatus === "Success"
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-600 text-white"
                  }`}
                >
                  {selectedTx.paymentStatus}
                </span>
                <p className="text-[10px] text-slate-400 mt-1 font-mono">{selectedTx.paymentMode}</p>
              </div>
            </div>

            {/* What has really happened with this payment, from its record */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Progress</h4>
              <ol className="space-y-3 pl-2 border-l-2 border-slate-200">
                {donationSteps(selectedTx).map((step) => (
                  <li key={step.title} className="pl-3 relative">
                    <span
                      className={`absolute -left-[15px] top-1 w-3 h-3 rounded-full ring-4 ring-white ${step.done ? "bg-emerald-500" : "bg-slate-300"}`}
                    />
                    <p className={`text-xs font-bold ${step.done ? "text-slate-900" : "text-slate-600"}`}>{step.title}</p>
                    {step.note && <p className="text-[11px] text-slate-500 break-words">{step.note}</p>}
                  </li>
                ))}
              </ol>
            </div>

            {/* Donor Information */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Donor Profile &amp; Contact
              </h4>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">Donor Name</p>
                  <p className="font-bold text-slate-900 mt-0.5">{selectedTx.donorName}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">Donor Type</p>
                  <p className="font-bold text-slate-900 mt-0.5">{selectedTx.donorType || "Individual"}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">Email Address</p>
                  <p className="font-semibold text-slate-700 mt-0.5 font-mono text-[11px] truncate">
                    {selectedTx.email}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">Phone Number</p>
                  <p className="font-semibold text-slate-700 mt-0.5 font-mono text-[11px]">
                    {selectedTx.phone}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">80G Tax Exemption PAN</p>
                  <p className="font-mono font-bold text-emerald-800 mt-0.5">
                    {selectedTx.pan || "Not Claimed"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400 font-medium">Location</p>
                  <p className="font-medium text-slate-700 mt-0.5">
                    {[selectedTx.city, selectedTx.state].filter(Boolean).join(", ") || "India"}
                  </p>
                </div>
              </div>
            </div>

            {/* Allocation & Work Area */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Programme &amp; Work Area Allocation
              </h4>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  {WORK_AREA_NAMES[selectedTx.workAreaId] || selectedTx.workAreaId}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-mono font-bold text-[10px]">
                  {selectedTx.workAreaId}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{selectedTx.financialType}</p>
            </div>

            <DonationFormDetails tx={selectedTx} />

            {/* Action Buttons */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-2.5">
              <button
                onClick={() => handleDownloadPdf(selectedTx.receiptNo)}
                disabled={isDownloading}
                className="w-full sm:flex-1 py-2.5 px-3 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                {isDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{selectedTx.taxExemption ? "Download 80G receipt" : "Download receipt"}</span>
              </button>

              <Can do="finance.receipt:edit">
                <button
                  onClick={() => handleResendEmail(selectedTx.receiptNo)}
                  disabled={isResending}
                  className="w-full sm:flex-1 py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isResending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                  <span>Re-send Receipt Email</span>
                </button>
              </Can>
            </div>
          </div>
        </div>
      )}

      {/* ── RECORD MANUAL OFFLINE DONATION MODAL ── */}
      {isRecordDonationOpen && (
        <RecordDonationModal
          onClose={() => setIsRecordDonationOpen(false)}
          onSuccess={() => {
            setIsRecordDonationOpen(false);
            fetchTransactions();
          }}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// RECORD DONATION MODAL (Integrated Component)
// ─────────────────────────────────────────────────────────────
function RecordDonationModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    donorName: "",
    donorType: "Individual",
    email: "",
    phone: "",
    pan: "",
    amount: "",
    paymentMode: "Bank Transfer",
    paymentReference: "",
    financialType: "General Donation",
    workAreaId: "HLT",
    taxExemption: true,
    notes: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.donorName || !formData.amount) {
      toast.error("Please enter donor name and donation amount");
      return;
    }

    setSubmitting(true);
    try {
      await financeApi.recordManualDonation({
        donorName: formData.donorName,
        donorType: formData.donorType,
        email: formData.email || undefined,
        phone: formData.phone || undefined,
        pan: formData.pan || undefined,
        amount: Number(formData.amount),
        paymentMode: formData.paymentMode,
        paymentReference: formData.paymentReference,
        financialType: formData.financialType,
        workAreaId: formData.workAreaId,
        taxExemption: formData.taxExemption,
        notes: formData.notes,
      });

      toast.success("Manual donation recorded with atomic 80G receipt!");
      onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Failed to record donation");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <PlusCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Record Offline Donation</h3>
              <p className="text-[11px] text-slate-500">Atomic counter 80G receipt + append-only ledger entry</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700">Donor Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Ayesha Khan"
                value={formData.donorName}
                onChange={(e) => setFormData({ ...formData, donorName: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700">Donor Type</label>
              <select
                value={formData.donorType}
                onChange={(e) => setFormData({ ...formData, donorType: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="Individual">Individual</option>
                <option value="Corporate">Corporate / CSR</option>
                <option value="Trust">Trust / NGO Partner</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700">Amount (₹) *</label>
              <input
                type="number"
                required
                min={1}
                placeholder="50000"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700">Payment Mode</label>
              <select
                value={formData.paymentMode}
                onChange={(e) => setFormData({ ...formData, paymentMode: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                <option value="UPI">Direct UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
                <option value="Grant">Grant / Institutional</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700">Bank UTR / Cheque No</label>
              <input
                type="text"
                placeholder="e.g. UTR-98721345"
                value={formData.paymentReference}
                onChange={(e) => setFormData({ ...formData, paymentReference: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700">Work Area Sector</label>
              <select
                value={formData.workAreaId}
                onChange={(e) => setFormData({ ...formData, workAreaId: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="HLT">Healthcare (HLT)</option>
                <option value="EDU">Education (EDU)</option>
                <option value="SLE">Livelihoods (SLE)</option>
                <option value="WYE">Women &amp; Youth (WYE)</option>
                <option value="ENV">Environment (ENV)</option>
                <option value="SJL">Social Justice (SJL)</option>
                <option value="AGR">Agriculture (AGR)</option>
                <option value="HRR">Humanitarian Relief (HRR)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700">Email Address</label>
              <input
                type="email"
                placeholder="donor@example.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-700">Donor PAN (for 80G)</label>
              <input
                type="text"
                placeholder="ABCPE1234F"
                value={formData.pan}
                onChange={(e) => setFormData({ ...formData, pan: e.target.value.toUpperCase() })}
                className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono uppercase focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Record &amp; Issue Receipt</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
