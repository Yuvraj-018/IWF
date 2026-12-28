import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CreditCard, Download, Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import Pagination from "../../components/common/Pagination";
import { inr } from "../../components/finance/FinanceFields";
import { financeApi } from "../../services/financeApi";

type Tab = "payments" | "settlements" | "disputes";

const STATUS: Record<string, { label: string; tone: string; hint: string }> = {
  paid: { label: "Paid", tone: "bg-emerald-50 text-emerald-700 border-emerald-200", hint: "Money received" },
  failed: { label: "Failed", tone: "bg-rose-50 text-rose-700 border-rose-200", hint: "The bank or card refused it" },
  left: { label: "Not finished", tone: "bg-slate-100 text-slate-600 border-slate-200", hint: "Opened the payment and left" },
  started: { label: "In progress", tone: "bg-blue-50 text-blue-700 border-blue-200", hint: "Started in the last hour" },
  authorized: { label: "To be captured", tone: "bg-amber-50 text-amber-700 border-amber-200", hint: "Capture it in Razorpay" },
};

const DISPUTE: Record<string, string> = {
  open: "Open: answer it in Razorpay",
  under_review: "The bank is reviewing it",
  action_required: "Razorpay needs an answer",
  won: "Won: ISLAH keeps the money",
  lost: "Lost: the money went back",
  closed: "Closed",
};

const when = (d?: string) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "–";
const day = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "–");
const input = "px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-800 focus:outline-none focus:border-[#f97316]";
const th = "py-2.5 px-4 font-bold";
const td = "py-3 px-4 align-top";

export default function OnlinePayments() {
  const { can } = useAuth();
  const tabs = (
    [
      ["payments", "Payments", can("finance.donation:view")],
      ["settlements", "Transfers to bank", can("finance.reconciliation:view")],
      ["disputes", "Disputes", can("finance.refund:view")],
    ] as Array<[Tab, string, boolean]>
  ).filter(([, , allowed]) => allowed);
  const [tab, setTab] = useState<Tab>("payments");

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
          <CreditCard className="w-6 h-6 text-[#f97316]" /> Online Payments
        </h1>
        <p className="text-xs text-slate-500 mt-1 max-w-3xl">
          Every payment started on the website, the failed and unfinished ones too. Only paid ones count as income.
        </p>
      </div>
      <div className="flex gap-2 border-b border-slate-200 overflow-x-auto overflow-y-hidden" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-xs font-bold whitespace-nowrap border-b-2 -mb-px cursor-pointer ${
              tab === id ? "border-[#f97316] text-[#c2410c]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "payments" && <Payments />}
      {tab === "settlements" && <Settlements />}
      {tab === "disputes" && <Disputes />}
    </div>
  );
}

/** Loads a list again when `key` changes; a slower, older answer is dropped. */
function useList<T>(key: string, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    load()
      .then((res) => current && setData(res))
      .catch((err: Error) => current && setError(err.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [key, turn]);
  return { data, loading, error, reload: () => setTurn((t) => t + 1) };
}

function Table({ head, loading, error, empty, count, children }: { head: string[]; loading: boolean; error: string; empty: string; count: number; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
          <tr>
            {head.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={`divide-y divide-slate-100 ${loading ? "opacity-50" : ""}`}>
          {error || !count ? (
            <tr>
              <td colSpan={head.length} className={`py-10 text-center ${error ? "text-rose-600" : "text-slate-500"}`}>
                {error || (loading ? "Loading…" : empty)}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

function Payments() {
  const { can } = useAuth();
  const [status, setStatus] = useState("all");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [checking, setChecking] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [typed]);

  const params = { status, kind, from, to, search, page, limit: 20 };
  const { data, loading, error, reload } = useList(JSON.stringify(params), () => financeApi.getPaymentAttempts(params));
  const rows: any[] = data?.data || [];
  const filter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    set(e.target.value);
    setPage(1);
  };

  const check = async (orderId: string) => {
    setChecking(orderId);
    try {
      const res = await financeApi.checkPaymentAttempt(orderId);
      if (res.paid) toast.success(res.message);
      else toast.info(res.message);
      if (res.paid) reload();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setChecking("");
    }
  };

  return (
    <div className="space-y-4">
      <MissingMembershipFees />
      <div>
        <p className="text-[11px] font-bold text-slate-500 mb-2">Last 7 days</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {["paid", "failed", "left", "authorized"].map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatus(status === s ? "all" : s);
                setPage(1);
              }}
              aria-pressed={status === s}
              className={`text-left bg-white rounded-xl border px-4 py-3 cursor-pointer hover:border-[#f97316] ${status === s ? "border-[#f97316]" : "border-slate-200"}`}
            >
              <span className="block text-[11px] font-semibold text-slate-500">{STATUS[s].label}</span>
              <span className="block text-lg font-black text-slate-900">{data?.week?.[s]?.count || 0}</span>
              <span className="block text-[11px] text-slate-500">
                {data?.week?.[s] ? inr(data.week[s].amountPaise / 100) : STATUS[s].hint}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input aria-label="Search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, mobile, email or payment ID" className={`${input} pl-8 w-64`} />
        </label>
        <select aria-label="Status" value={status} onChange={filter(setStatus)} className={input}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS).map(([k, s]) => (
            <option key={k} value={k}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="For" value={kind} onChange={filter(setKind)} className={input}>
          <option value="">Donations and memberships</option>
          <option value="donation">Donations</option>
          <option value="membership">Memberships</option>
        </select>
        <input type="date" aria-label="From" value={from} max={to || undefined} onChange={filter(setFrom)} className={input} />
        <span className="text-xs text-slate-500">to</span>
        <input type="date" aria-label="To" value={to} min={from || undefined} onChange={filter(setTo)} className={input} />
      </div>

      <Table head={["Started", "Person", "For", "Amount", "Status", ""]} loading={loading} error={error} count={rows.length} empty="No payments match this filter.">
        {rows.map((r) => {
          const s = STATUS[r.status] || STATUS.started;
          return (
            <tr key={r._id}>
              <td className={`${td} whitespace-nowrap text-slate-600`}>{when(r.createdAt)}</td>
              <td className={td}>
                <span className="block font-bold text-slate-900">{r.name || "–"}</span>
                <span className="block text-slate-500">{[r.phone, r.email].filter(Boolean).join(" · ")}</span>
              </td>
              <td className={td}>
                <span className="block capitalize text-slate-800">{r.kind}</span>
                <span className="block text-slate-500">{r.purpose}</span>
              </td>
              <td className={`${td} font-bold text-slate-900 whitespace-nowrap`}>{inr(r.amountPaise / 100)}</td>
              <td className={td}>
                <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold ${s.tone}`}>{s.label}</span>
                {r.failureReason && r.status !== "paid" && <span className="block text-slate-500 mt-1 max-w-[260px]">{r.failureReason}</span>}
                <span className="block font-mono text-[10px] text-slate-400 mt-1">{r.paymentId || r.orderId}</span>
              </td>
              <td className={`${td} text-right`}>
                {r.status !== "paid" && can("finance.donation:create") && (
                  <button
                    onClick={() => check(r.orderId)}
                    disabled={checking === r.orderId}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:border-[#f97316] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {checking === r.orderId ? "Asking Razorpay…" : "Check with Razorpay"}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      <Pagination page={page} pages={data?.pagination?.pages || 1} total={data?.pagination?.total} limit={20} onPageChange={setPage} />
    </div>
  );
}

/** Fees paid before memberships were written to the ledger. The notice is gone once they are added. */
function MissingMembershipFees() {
  const { can } = useAuth();
  const [missing, setMissing] = useState<{ count: number; amountRupees: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => financeApi.getMissingMembershipFees().then((r) => setMissing(r.data)).catch(() => setMissing(null));
  useEffect(() => {
    load();
  }, []);
  if (!missing?.count) return null;
  const add = async () => {
    setBusy(true);
    try {
      toast.success((await financeApi.addMissingMembershipFees()).message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      await load();
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
      <p>
        <b>{missing.count} membership fees</b> ({inr(missing.amountRupees)}) were paid online but are not in the finance books yet.
      </p>
      {can("finance.donation:create") && (
        <button onClick={add} disabled={busy} className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50">
          {busy ? "Adding…" : "Add them to the books"}
        </button>
      )}
    </div>
  );
}

function Settlements() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useList(String(page), () => financeApi.getSettlements(page));
  const rows: any[] = data?.data || [];
  const fetchNow = async () => {
    setBusy(true);
    try {
      toast.success((await financeApi.fetchSettlements()).message);
      reload();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600 max-w-2xl">
          Razorpay sends many payments to the bank in one transfer, less its fees.{" "}
          {data?.notInBank?.count ? (
            <b className="text-amber-800">
              {data.notInBank.count} transfers ({inr(data.notInBank.amountPaise / 100)}) are not found in a bank statement yet.
            </b>
          ) : (
            "Upload the bank statement to match them."
          )}{" "}
          <Link to="/finance/reconciliation" className="font-bold text-[#c2410c] hover:underline">
            Bank Reconciliation
          </Link>
        </p>
        {can("finance.reconciliation:create") && (
          <button onClick={fetchNow} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#071527] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Get from Razorpay
          </button>
        )}
      </div>
      <Table head={["Date", "Settlement", "Before fees", "Fees and GST", "Sent to bank", "In bank statement"]} loading={loading} error={error} count={rows.length} empty="No transfers yet. They appear after Razorpay settles the first payments.">
        {rows.map((s) => (
          <tr key={s._id}>
            <td className={`${td} whitespace-nowrap text-slate-600`}>{day(s.settledAt)}</td>
            <td className={td}>
              <span className="block font-mono text-slate-800">{s.settlementId}</span>
              {s.utr && <span className="block text-slate-500">UTR {s.utr}</span>}
            </td>
            <td className={td}>{inr((s.amountPaise + s.feesPaise) / 100)}</td>
            <td className={td}>{inr(s.feesPaise / 100)}</td>
            <td className={`${td} font-bold text-slate-900`}>{inr(s.amountPaise / 100)}</td>
            <td className={td}>
              {s.bankLineId ? (
                <span className="text-emerald-700 font-bold">Found, {day(s.bankLineId.date)}</span>
              ) : (
                <span className="text-amber-700 font-bold">Not found yet</span>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} pages={data?.pagination?.pages || 1} total={data?.pagination?.total} limit={20} onPageChange={setPage} />
    </div>
  );
}

function Disputes() {
  const { data, loading, error, reload } = useList("disputes", () => financeApi.getDisputes());
  const rows: any[] = data?.data || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600 max-w-2xl">
          A dispute means the donor&apos;s bank asked for the money back. Answer it in the Razorpay dashboard before the last date.
        </p>
        <button onClick={reload} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>
      <Table head={["Opened", "Donor", "Amount", "Reason", "Answer by", "Status"]} loading={loading} error={error} count={rows.length} empty="No disputes.">
        {rows.map((d) => (
          <tr key={d._id}>
            <td className={`${td} whitespace-nowrap text-slate-600`}>{day(d.createdAt)}</td>
            <td className={td}>
              <span className="block font-bold text-slate-900">{d.donationId?.donorName || "–"}</span>
              <span className="block font-mono text-[10px] text-slate-500">{d.donationId?.receiptNo || d.paymentId}</span>
            </td>
            <td className={`${td} font-bold`}>{inr(d.amountPaise / 100)}</td>
            <td className={td}>{d.reason || "–"}</td>
            <td className={td}>{day(d.respondBy)}</td>
            <td className={`${td} font-bold ${d.status === "lost" ? "text-rose-700" : d.status === "won" || d.status === "closed" ? "text-slate-600" : "text-amber-700"}`}>
              {DISPUTE[d.status] || d.status}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
