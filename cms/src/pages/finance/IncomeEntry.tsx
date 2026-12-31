import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Heart, Loader2, X, XCircle } from "lucide-react";
import { financeApi, FinancialDashboardOverviewData } from "../../services/financeApi";
import { useAuth } from "../../context/AuthContext";
import { Link } from "react-router-dom";
import { EvidenceField, EvidenceLinks, InitiativeSelect, PatientSelect, useFinanceTaxonomy } from "../../components/finance/FinanceFields";

const inputCls =
  "w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none";
const labelCls = "text-[11px] font-bold text-slate-700";

function formatINR(val: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val || 0);
}

/**
 * Manual income entry (cash, cheque, bank transfer). Saved as "submitted"; a different
 * finance user approves it before a receipt number or ledger entry is created.
 */
export function RecordIncomeModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const taxonomy = useFinanceTaxonomy();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    donorName: "",
    donorType: "Individual",
    email: "",
    phone: "",
    pan: "",
    amount: "",
    paymentMode: "Cash",
    paymentReference: "",
    receivedDate: new Date().toISOString().slice(0, 10),
    incomeHead: "individual_donation",
    workAreaId: "GEN",
    initiativeId: "",
    patientSlug: "",
    evidenceUrls: [] as string[],
    office: "",
    financialType: "General Donation",
    isPublicConsent: false,
    notes: "",
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.donorName.trim() || !(Number(form.amount) > 0)) {
      toast.error("Enter the donor name and an amount");
      return;
    }
    if (form.paymentMode !== "Cash" && !form.paymentReference.trim()) {
      toast.error("Enter the cheque number or bank reference (UTR)");
      return;
    }
    setSubmitting(true);
    try {
      const res = await financeApi.recordManualDonation({
        donorName: form.donorName.trim(),
        donorType: form.donorType,
        email: form.email || undefined,
        phone: form.phone || undefined,
        pan: form.pan || undefined,
        amount: Number(form.amount),
        paymentMode: form.paymentMode,
        paymentReference: form.paymentReference || undefined,
        receivedDate: form.receivedDate,
        incomeHead: form.incomeHead,
        workAreaId: form.workAreaId,
        initiativeId: form.initiativeId || undefined,
        patientSlug: (form.workAreaId === "HLT" && form.patientSlug) || undefined,
        evidenceUrls: form.evidenceUrls,
        office: form.office || undefined,
        financialType: form.financialType,
        isPublicConsent: form.isPublicConsent,
        notes: form.notes || undefined,
      });
      toast.success(res.message || "Income entry submitted for approval");
      onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Failed to record income");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Heart className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Record Offline Income</h3>
              <p className="text-[11px] text-slate-500">
                Cash, cheque or bank transfer. Another finance user approves it before the receipt is issued.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Donor / Payer Name *</label>
              <input required value={form.donorName} onChange={(e) => set({ donorName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Payer Type</label>
              <select
                value={form.donorType}
                onChange={(e) => {
                  const donorType = e.target.value;
                  const corporate = donorType === "Corporate";
                  set({ donorType, incomeHead: corporate ? "organizational_donation" : "individual_donation" });
                }}
                className={inputCls}
              >
                <option value="Individual">Individual</option>
                <option value="Corporate">Organisation</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Amount (₹) *</label>
              <input type="number" min={1} required value={form.amount} onChange={(e) => set({ amount: e.target.value })} className={`${inputCls} font-bold`} />
            </div>
            <div>
              <label className={labelCls}>Payment Mode *</label>
              <select value={form.paymentMode} onChange={(e) => set({ paymentMode: e.target.value })} className={inputCls}>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Bank Transfer">Bank Transfer (NEFT/RTGS/UPI)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>{form.paymentMode === "Cheque" ? "Cheque No. *" : form.paymentMode === "Cash" ? "Cash Memo No." : "UTR / Reference *"}</label>
              <input value={form.paymentReference} onChange={(e) => set({ paymentReference: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>{form.paymentMode === "Cheque" ? "Cleared On *" : "Received On *"}</label>
              <input type="date" required max={new Date().toISOString().slice(0, 10)} value={form.receivedDate} onChange={(e) => set({ receivedDate: e.target.value })} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Income Head *</label>
              <select value={form.incomeHead} onChange={(e) => set({ incomeHead: e.target.value })} className={inputCls}>
                {(taxonomy?.incomeHeads || []).map((h) => (
                  <option key={h.code} value={h.code}>{h.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Sector / Fund</label>
              <select value={form.workAreaId} onChange={(e) => set({ workAreaId: e.target.value, initiativeId: "" })} className={inputCls}>
                <option value="GEN">General fund (not tied to a sector)</option>
                {(taxonomy?.workAreas || []).map((w) => (
                  <option key={w.code} value={w.code}>{w.name} ({w.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Initiative</label>
              <InitiativeSelect taxonomy={taxonomy} workArea={form.workAreaId} value={form.initiativeId} onChange={(initiativeId) => set({ initiativeId })} className={inputCls} />
            </div>
            {form.workAreaId === "HLT" && (
              <div>
                <label className={labelCls}>Patient (if given for one patient)</label>
                <PatientSelect taxonomy={taxonomy} value={form.patientSlug} onChange={(patientSlug) => set({ patientSlug })} className={inputCls} />
              </div>
            )}
            <div>
              <label className={labelCls}>Receiving Office</label>
              <select value={form.office} onChange={(e) => set({ office: e.target.value })} className={inputCls}>
                <option value="">Not specified</option>
                {(taxonomy?.offices || []).map((o) => (
                  <option key={o.code} value={o.code}>{o.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Email (for receipt)</label>
              <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>PAN (for 80G)</label>
              <input value={form.pan} onChange={(e) => set({ pan: e.target.value.toUpperCase() })} className={`${inputCls} uppercase font-mono`} />
            </div>
          </div>

          <EvidenceField label="Proof (cheque photo, bank slip, letter)" urls={form.evidenceUrls} onChange={(evidenceUrls) => set({ evidenceUrls })} />

          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className={inputCls} />
          </div>

          <label className="flex items-start gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={form.isPublicConsent} onChange={(e) => set({ isPublicConsent: e.target.checked })} className="mt-0.5" />
            <span>Donor has given written consent to be named in the public donor directory.</span>
          </label>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60">
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Submit for Approval</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Gross / gateway fee / net strip. Net is never presented as a bank balance. */
export function ReceiptBreakdown({ kpis }: { kpis: FinancialDashboardOverviewData["kpis"] }) {
  const items = [
    { label: "Gross received", value: kpis.grossReceived?.formatted ?? "₹ 0", hint: "Before gateway charges" },
    { label: "Gateway fees & GST", value: kpis.gatewayFees?.formatted ?? "₹ 0", hint: "Deducted by Razorpay" },
    { label: "Net received", value: kpis.netReceived?.formatted ?? "₹ 0", hint: kpis.partRefunds?.amountPaise ? `Gross minus fees and ${kpis.partRefunds.formatted} refunded, not a bank balance` : "Gross minus fees, not a bank balance" },
    {
      label: "Manual entries awaiting approval",
      value: String(kpis.manualAwaitingApproval?.count ?? 0),
      hint: kpis.manualAwaitingApproval?.count ? `${kpis.manualAwaitingApproval.formatted} not yet counted` : "Nothing pending",
    },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map((i) => (
        <div key={i.label} className="bg-white rounded-xl border border-slate-200/90 px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500">{i.label}</div>
          <div className="text-lg font-black text-slate-900 mt-0.5">{i.value}</div>
          <div className="text-[10px] text-slate-400">{i.hint}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * "Needs attention" panel from the finance spec's dashboard section, plus actual spend by work area.
 * Each tile links to the screen where the item is handled.
 */
export function AttentionChecks({ checks }: { checks?: FinancialDashboardOverviewData["checks"] }) {
  if (!checks) return null;
  const tiles = [
    { label: "Income not yet reconciled", value: checks.incomeAwaitingReconciliation.count, hint: checks.incomeAwaitingReconciliation.formatted, to: "/finance/reconciliation" },
    { label: "Expenses awaiting approval", value: checks.expensesAwaitingApproval, hint: "Submitted vouchers", to: "/finance/expenses" },
    { label: "Approved but unpaid", value: checks.unpaidCommitments.count, hint: `${checks.unpaidCommitments.formatted} committed`, to: "/finance/expenses" },
    { label: "Impact updates to review", value: checks.impactUpdatesAwaitingReview, hint: "Programme progress reports", to: "/programmes/initiatives" },
    { label: "Programmes overdue for update", value: checks.programmesAwaitingUpdate, hint: "Active, no approved update in 90 days", to: "/programmes/initiatives" },
  ];
  const maxSpend = Math.max(1, ...checks.spendByWorkArea.map((s) => s.amount));
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-4">
      <div className="text-xs font-bold text-slate-800">Needs attention</div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        {tiles.map((t) => (
          <Link
            key={t.label}
            to={t.to}
            className={`rounded-xl border px-3 py-2.5 transition hover:border-orange-400 ${t.value > 0 ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-slate-50/50"}`}
          >
            <div className="text-[10px] font-semibold text-slate-500 leading-tight">{t.label}</div>
            <div className={`text-lg font-black mt-0.5 ${t.value > 0 ? "text-amber-700" : "text-slate-400"}`}>{t.value}</div>
            <div className="text-[10px] text-slate-400 truncate">{t.hint}</div>
          </Link>
        ))}
      </div>
      <div>
        <div className="text-[11px] font-semibold text-slate-500 mb-2">Actual spend by work area (paid, this period)</div>
        {checks.spendByWorkArea.length === 0 ? (
          <p className="text-[11px] text-slate-400">No paid expenses in this period.</p>
        ) : (
          <div className="space-y-1.5">
            {checks.spendByWorkArea.map((s) => (
              <div key={s.code} className="flex items-center gap-2 text-[11px]">
                <span className="w-44 truncate text-slate-600" title={s.name}>{s.name}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-[#f97316] rounded-full" style={{ width: `${(s.amount / maxSpend) * 100}%` }} />
                </div>
                <span className="w-24 text-right font-bold text-slate-800">₹{s.amount.toLocaleString("en-IN")}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Newest approved progress reports, so spending is read next to the work done. */
export function RecentProgrammeUpdates({ updates }: { updates?: FinancialDashboardOverviewData["recentProgrammeUpdates"] }) {
  if (!updates?.length) return null;
  const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4">
      <div className="flex items-center justify-between gap-3 mb-2">
        <h3 className="text-xs font-bold text-slate-800">Recently approved programme updates</h3>
        <Link to="/programmes/initiatives" className="text-[11px] font-bold text-[#c2410c] hover:underline">
          All initiatives
        </Link>
      </div>
      <ul className="divide-y divide-slate-100 text-xs">
        {updates.map((u) => (
          <li key={u.id} className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className="font-semibold text-slate-900">
              {u.title} <span className="font-normal text-slate-500">{u.workArea}</span>
            </span>
            <span className="text-slate-600">
              {day(u.periodFrom)} to {day(u.periodTo)} · {u.reached.toLocaleString("en-IN")} people
              {typeof u.progressPct === "number" ? ` · ${u.progressPct}% done` : ""} · {u.onWebsite ? "on the website" : "internal"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Approval queue for manual income (maker-checker). Hidden for users who cannot approve. */
export function ManualIncomeApprovals({ onChange }: { onChange?: () => void }) {
  const { can } = useAuth();
  const allowed = can("finance.donation:approve");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await financeApi.getPendingManualIncome("submitted");
      setRows(res.data || []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load pending income");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) load();
  }, [allowed]);

  if (!allowed || (!loading && rows.length === 0)) return null;

  const review = async (id: string, action: "approve" | "reject") => {
    let comments: string | undefined;
    if (action === "reject") {
      comments = window.prompt("Reason for rejecting this entry?") || undefined;
      if (!comments) return;
    } else if (!window.confirm("Approve this entry? A receipt number will be issued and it will count as income.")) {
      return;
    }
    setBusyId(id);
    try {
      const res = await financeApi.reviewManualIncome(id, { action, comments });
      toast.success(res.message);
      setRows((r) => r.filter((x) => x._id !== id));
      onChange?.();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <Clock className="w-4 h-4 text-amber-600" />
        <h3 className="text-sm font-bold text-slate-900">Offline income awaiting approval</h3>
        <span className="text-[11px] text-slate-500">You cannot approve entries you recorded yourself.</span>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1.5 pr-3 font-semibold">Payer</th>
                <th className="py-1.5 pr-3 font-semibold">Amount</th>
                <th className="py-1.5 pr-3 font-semibold">Mode / Ref</th>
                <th className="py-1.5 pr-3 font-semibold">Head / Fund</th>
                <th className="py-1.5 pr-3 font-semibold">Received</th>
                <th className="py-1.5 pr-3 font-semibold">Entered by</th>
                <th className="py-1.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id} className="border-t border-amber-200/60">
                  <td className="py-2 pr-3 font-semibold text-slate-800">
                    {r.donorName}
                    <div>{r.evidenceUrls?.length ? <EvidenceLinks urls={r.evidenceUrls} /> : <span className="text-[10px] font-normal text-slate-500">No proof attached</span>}</div>
                  </td>
                  <td className="py-2 pr-3 font-bold">{formatINR(r.amount)}</td>
                  <td className="py-2 pr-3">{r.paymentMode}<div className="font-mono text-[10px] text-slate-500">{r.transactionId}</div></td>
                  <td className="py-2 pr-3">{r.incomeHead?.replace(/_/g, " ")}<div className="text-[10px] text-slate-500">{r.workAreaId}{r.patientSlug ? ` · patient ${r.patientSlug}` : ""}{r.office ? ` · ${r.office}` : ""}</div></td>
                  <td className="py-2 pr-3">{r.receivedDate ? new Date(r.receivedDate).toLocaleDateString("en-IN") : "—"}</td>
                  <td className="py-2 pr-3 text-slate-500">{r.submittedBy}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <button disabled={busyId === r._id} onClick={() => review(r._id, "approve")} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold mr-1.5 disabled:opacity-50">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button disabled={busyId === r._id} onClick={() => review(r._id, "reject")} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 font-bold disabled:opacity-50">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
