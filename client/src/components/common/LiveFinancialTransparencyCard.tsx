import React, { useEffect, useState } from "react";
import { ShieldCheck, CheckCircle2, TrendingUp, HeartHandshake, ExternalLink } from "lucide-react";
import { API_BASE_URL } from "@/services/apiClient";

interface PublicFinancialData {
  snapshotNo?: string;
  title?: string;
  fy?: string;
  reportingPeriod?: string;
  totalDonationsReceivedRupees?: number;
  totalExpenditureIncurredRupees?: number;
  netReserveBalanceRupees?: number;
  sectorSpendBreakdown?: Array<{
    code?: string;
    workAreaId?: string;
    name: string;
    amountRupees?: number;
    percentage: number;
  }>;
  transparencyPillars?: string[];
  lastAuditedAt?: string;
  refundsRupees?: number;
  committedRupees?: number;
  reconciledPercentage?: number;
  periodFrom?: string;
  periodTo?: string;
  publishedAt?: string;
  lastUpdatedAt?: string;
}

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtINR = (n?: number) => (n === undefined ? "—" : `₹ ${Number(n).toLocaleString("en-IN")}`);

export default function LiveFinancialTransparencyCard() {
  const [data, setData] = useState<PublicFinancialData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE_URL}/public/transparency/financial-summary`, { cache: "no-store" })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setData(res.data);
        }
      })
      .catch((err) => {
        console.warn("Transparency live fetch fallback:", err);
      })
      .finally(() => setLoading(false));
  }, []);

  const totalDonations = data?.totalDonationsReceivedRupees;
  const totalExpenditure = data?.totalExpenditureIncurredRupees;
  const netReserve = data?.netReserveBalanceRupees;
  const sectors = data?.sectorSpendBreakdown || [];

  // Only an approved, published snapshot is shown. Nothing published yet → no card.
  if (loading || !data) return null;

  return (
    <div className="bg-gradient-to-br from-[#071527] to-[#0d223f] text-white rounded-2xl p-6 sm:p-8 shadow-2xl border border-emerald-500/20 my-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Approved Financial Summary</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
            {data.title || `Financial Summary FY ${data.fy}`}
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Reporting period {fmtDate(data.periodFrom)} – {fmtDate(data.periodTo)}. Figures come from the foundation's
            finance records and were approved before publication. No individual donor details are shown.
          </p>
        </div>

        <div className="text-right shrink-0">
          <span className="text-[11px] text-slate-400 block">Published {fmtDate(data.publishedAt || data.lastAuditedAt)}</span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{data.reconciledPercentage ?? 0}% reconciled with bank</span>
          </span>
        </div>
      </div>

      {/* 3 Column Volume Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 my-6">
        <div className="bg-white/5 border border-white/10 rounded-xl p-4">
          <span className="text-xs text-slate-400">Received</span>
          <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-400 mt-1">{fmtINR(totalDonations)}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            Donations, grants and fees{data.refundsRupees ? ` · ${fmtINR(data.refundsRupees)} refunded` : ""}
          </span>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-xl p-4">
          <span className="text-xs text-slate-400">Spent</span>
          <div className="text-xl sm:text-2xl font-bold font-mono text-amber-400 mt-1">{fmtINR(totalExpenditure)}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Payments made in the period</span>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-xl p-4">
          <span className="text-xs text-slate-400">Committed</span>
          <div className="text-xl sm:text-2xl font-bold font-mono text-teal-300 mt-1">{fmtINR(data.committedRupees)}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            Approved but not yet paid{netReserve !== undefined ? ` · received less spent ${fmtINR(netReserve)}` : ""}
          </span>
        </div>
      </div>

      {/* Sector Allocation Breakdown */}
      <div className="space-y-3 pt-2">
        <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">
          Spending by Sector
        </span>
        <div className="space-y-2.5">
          {sectors.map((sec, i) => (
            <div key={i} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-200 font-medium">{sec.name}</span>
                <span className="font-mono text-emerald-300 font-bold">
                  {sec.percentage}% {sec.amountRupees ? `(₹ ${Number(sec.amountRupees).toLocaleString("en-IN")})` : ""}
                </span>
              </div>
              <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full"
                  style={{ width: `${sec.percentage}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Privacy Notice Footer */}
      <div className="mt-8 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-emerald-400" />
          <span>Transparency Builds Trust</span>
        </div>
        <div className="font-mono text-[11px]">
          Last updated: {fmtDate(data.lastUpdatedAt || data.publishedAt)}
        </div>
      </div>
    </div>
  );
}

