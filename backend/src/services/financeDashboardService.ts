import { Types } from "mongoose";
import { WORK_AREAS, GENERAL_FUND, EXPENSE_HEADS, normalizeWorkArea, workAreaName } from "../config/financeTaxonomy.js";
import { Donation } from "../models/Donation.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { ProgrammeInitiative } from "../models/ProgrammeInitiative.js";
import { ProgrammeUpdate } from "../models/ProgrammeUpdate.js";
import { Expense } from "../models/Expense.js";
import { Refund } from "../models/Refund.js";
import { BankStatementLine } from "../models/BankStatement.js";
import { INCOME_TYPES, SPENT, ledgerMatch, scopeMatch, signedPaise } from "./reportService.js";
import { endOfIstMonth, istDay, istDayRange, istMidnight, istYearMonth } from "../utils/dateUtils.js";

export interface DashboardQueryParams {
  from?: string;
  to?: string;
  interval?: "daily" | "weekly" | "monthly";
  workAreaId?: string;
  initiativeId?: string;
  office?: string;
}

/** Match for the chosen work area, initiative and office, spread into every query of the overview. */
type Scope = Record<string, any>;

/** Money that came in, also when a part of it was given back later. */
const RECEIVED = { $in: ["Success", "Partially Refunded"] };

export function formatIndianRupee(amount: number): string {
  if (isNaN(amount) || amount === 0) return "₹ 0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Percentage change from the previous period. Returns null when there is nothing to
 * compare against (previous period was zero), so the UI shows "new" instead of a fake +100%.
 */
export function calculateDelta(current: number, previous: number): number | null {
  if (previous === 0) {
    return current > 0 ? null : 0;
  }
  const delta = ((current - previous) / previous) * 100;
  return Math.round(delta * 10) / 10;
}

export function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 60) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 30) return `${diffDays} days ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** The same choice for initiatives and their progress updates, which name these fields differently. */
function programmeScope(scope: Scope): { initiatives: Scope; updates: Scope } {
  const { workAreaId, initiativeId, office } = scope;
  const sector = workAreaId ? { sectorCode: workAreaId } : {};
  const id = initiativeId && Types.ObjectId.isValid(initiativeId) ? new Types.ObjectId(String(initiativeId)) : null;
  return {
    initiatives: { ...sector, ...(id ? { _id: id } : {}), ...(office ? { office } : {}) },
    updates: { ...sector, ...(id ? { initiativeId: id } : {}) },
  };
}

export class FinanceDashboardService {
  /**
   * Resolves query dates with boundary safety
   */
  private resolveDates(params: DashboardQueryParams) {
    // Days in India, whatever the server's clock, so that the dashboard and the reports agree.
    const { from, to } = istDayRange(params.from, params.to);
    const { year, month } = istYearMonth(new Date());
    const startDate = from ?? istMidnight(year, month, 1);
    const endDate = to ?? endOfIstMonth(year, month);

    // Preceding period with exact equivalent duration
    const periodMs = endDate.getTime() - startDate.getTime() + 1;
    const prevEndDate = new Date(startDate.getTime() - 1);
    const prevStartDate = new Date(prevEndDate.getTime() - periodMs + 1);

    return { startDate, endDate, prevStartDate, prevEndDate };
  }

  /**
   * Main aggregator method for financial overview dashboard
   */
  async getOverviewData(params: DashboardQueryParams) {
    const { startDate, endDate, prevStartDate, prevEndDate } = this.resolveDates(params);
    const interval = params.interval || "monthly";
    const { workAreaId, initiativeId, office } = params;
    const scope = scopeMatch({ workAreaId, initiativeId, office });
    // Without a choice this is empty and costs nothing.
    const ledgerScope = await ledgerMatch({ workAreaId, initiativeId, office });

    const [
      kpis,
      donationTrends,
      donationsByCategory,
      recentTransactions,
      expenseSummary,
      monthlyFinancialSummary,
      recentActivity,
      checks,
      recentProgrammeUpdates,
    ] = await Promise.all([
      this.getKpis(startDate, endDate, prevStartDate, prevEndDate, scope),
      // Never chart future periods: anchor at today when the range ends later (e.g. current FY).
      this.getDonationTrends(startDate, new Date(Math.min(endDate.getTime(), Date.now())), interval, scope, ledgerScope),
      this.getDonationsByCategory(startDate, endDate, scope),
      this.getRecentTransactions(10, scope),
      this.getExpenseSummary(startDate, endDate, ledgerScope),
      this.getMonthlyFinancialSummary(startDate, endDate, prevStartDate, prevEndDate, scope, ledgerScope),
      this.getRecentActivity(),
      this.getAttentionChecks(startDate, endDate, scope, ledgerScope),
      this.getRecentProgrammeUpdates(scope),
    ]);

    return {
      period: {
        from: istDay(startDate),
        to: istDay(endDate),
        interval,
      },
      kpis,
      donationTrends,
      donationsByCategory,
      recentTransactions,
      expenseSummary,
      monthlyFinancialSummary,
      recentActivity,
      checks,
      recentProgrammeUpdates,
    };
  }

  /**
   * "Needs attention" figures from the finance spec's dashboard section: unreconciled income,
   * expense approvals, unpaid commitments, overdue programme updates, and spend by work area.
   * All are counts or small grouped sums; they run in parallel with the rest of the overview.
   */
  private async getAttentionChecks(startDate: Date, endDate: Date, scope: Scope, ledgerScope: Scope) {
    const programme = programmeScope(scope);
    const staleBefore = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const [unreconciled, expensesSubmitted, unpaid, updatesSubmitted, programmesStale, spendRows] = await Promise.all([
      LedgerEntry.aggregate([
        {
          $match: {
            ...ledgerScope,
            direction: "credit",
            type: { $in: INCOME_TYPES },
            "reconciliation.status": { $ne: "reconciled" },
            effectiveDate: { $gte: startDate, $lte: endDate },
          },
        },
        { $group: { _id: null, count: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
      Expense.countDocuments({ ...scope, status: "submitted" }),
      Expense.aggregate([
        { $match: { ...scope, status: "approved", "payment.status": "unpaid" } },
        { $group: { _id: null, count: { $sum: 1 }, amountPaise: { $sum: "$amountPaise" } } },
      ]),
      ProgrammeUpdate.countDocuments({ ...programme.updates, status: "submitted" }),
      ProgrammeInitiative.countDocuments({
        ...programme.initiatives,
        status: "Active",
        $or: [{ lastUpdateAt: { $exists: false } }, { lastUpdateAt: { $lt: staleBefore } }],
      }),
      LedgerEntry.aggregate([
        { $match: { ...ledgerScope, ...SPENT, effectiveDate: { $gte: startDate, $lte: endDate } } },
        { $group: { _id: "$workAreaId", amountPaise: signedPaise("debit") } },
      ]),
    ]);

    const spend = new Map<string, number>();
    for (const r of spendRows as Array<{ _id: string | null; amountPaise: number }>) {
      const code = normalizeWorkArea(r._id);
      spend.set(code, (spend.get(code) || 0) + (r.amountPaise || 0));
    }
    const spendByWorkArea = [...WORK_AREAS, GENERAL_FUND]
      .map((a) => ({ code: a.code, name: a.name, amount: Math.round((spend.get(a.code) || 0) / 100) }))
      .filter((a) => a.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const u = unreconciled[0] || { count: 0, amountPaise: 0 };
    const c = unpaid[0] || { count: 0, amountPaise: 0 };
    return {
      incomeAwaitingReconciliation: { count: u.count, amount: Math.round(u.amountPaise / 100), formatted: formatIndianRupee(Math.round(u.amountPaise / 100)) },
      expensesAwaitingApproval: expensesSubmitted,
      unpaidCommitments: { count: c.count, amount: Math.round(c.amountPaise / 100), formatted: formatIndianRupee(Math.round(c.amountPaise / 100)) },
      impactUpdatesAwaitingReview: updatesSubmitted,
      programmesAwaitingUpdate: programmesStale,
      spendByWorkArea,
    };
  }

  /**
   * 1. Top 5 KPI Cards
   */
  private async getKpis(
    startDate: Date,
    endDate: Date,
    prevStartDate: Date,
    prevEndDate: Date,
    scope: Scope
  ) {
    const onlineModesRegex = /online|razorpay|upi|card|netbanking/i;

    // One aggregation for both periods (it used to be four sequential queries).
    const successGroup = {
      _id: null,
      totalAmount: { $sum: "$amount" },
      totalCount: { $sum: 1 },
      grossPaise: { $sum: { $ifNull: ["$grossPaise", { $ifNull: ["$amountPaise", { $multiply: ["$amount", 100] }] }] } },
      feePaise: { $sum: { $ifNull: ["$feePaise", 0] } }, // GST is already inside the fee
      onlineAmount: {
        $sum: { $cond: [{ $regexMatch: { input: "$paymentMode", regex: onlineModesRegex } }, "$amount", 0] },
      },
      offlineAmount: {
        $sum: { $cond: [{ $regexMatch: { input: "$paymentMode", regex: onlineModesRegex } }, 0, "$amount"] },
      },
      receiptsCount: { $sum: { $cond: [{ $ifNull: ["$receiptNo", false] }, 1, 0] } },
      receiptsWithEmail: {
        $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$email", ""] } }, 4] }, 1, 0] },
      },
    };
    const pendingGroup = { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } };
    const inCur = { $and: [{ $gte: ["$createdAt", startDate] }, { $lte: ["$createdAt", endDate] }] };
    const [facets] = await Donation.aggregate([
      {
        $match: {
          ...scope,
          paymentStatus: { $in: [...RECEIVED.$in, "Pending"] },
          createdAt: { $gte: prevStartDate, $lte: endDate },
        },
      },
      { $addFields: { _isCur: inCur } },
      {
        $facet: {
          currentSuccess: [{ $match: { paymentStatus: RECEIVED, _isCur: true } }, { $group: successGroup }],
          prevSuccess: [{ $match: { paymentStatus: RECEIVED, _isCur: false, createdAt: { $lte: prevEndDate } } }, { $group: successGroup }],
          // Manual entries waiting for approval are not "pending payments".
          currentPending: [{ $match: { paymentStatus: "Pending", approvalStatus: { $exists: false }, _isCur: true } }, { $group: pendingGroup }],
          prevPending: [{ $match: { paymentStatus: "Pending", approvalStatus: { $exists: false }, _isCur: false, createdAt: { $lte: prevEndDate } } }, { $group: pendingGroup }],
          awaitingApproval: [{ $match: { approvalStatus: "submitted" } }, { $group: pendingGroup }],
        },
      },
    ]);
    // The part given back of donations that are otherwise kept (fully refunded ones are not counted at all).
    const partly = await Donation.distinct("_id", {
      ...scope,
      paymentStatus: "Partially Refunded",
      createdAt: { $gte: startDate, $lte: endDate },
    });
    const givenBack = partly.length
      ? await Refund.aggregate([
          { $match: { donationId: { $in: partly }, status: { $in: ["processed", "approved"] } } },
          { $group: { _id: null, paise: { $sum: "$amountPaise" } } },
        ])
      : [];
    const refundPaise: number = givenBack[0]?.paise || 0;
    const currentSuccess = facets?.currentSuccess || [];
    const prevSuccess = facets?.prevSuccess || [];
    const currentPending = facets?.currentPending || [];
    const prevPending = facets?.prevPending || [];
    const awaiting = facets?.awaitingApproval?.[0] || { amount: 0, count: 0 };

    const cur = currentSuccess[0] || {
      totalAmount: 0,
      totalCount: 0,
      onlineAmount: 0,
      offlineAmount: 0,
      receiptsCount: 0,
      receiptsWithEmail: 0,
    };

    const prev = prevSuccess[0] || {
      totalAmount: 0,
      onlineAmount: 0,
      offlineAmount: 0,
      receiptsCount: 0,
    };

    const pendingCur = currentPending[0] || { amount: 0, count: 0 };
    const pendingPrev = prevPending[0] || { amount: 0 };

    const totalDonations = cur.totalAmount;
    const onlineDonations = cur.onlineAmount;
    const offlineDonations = cur.offlineAmount;

    const onlineShare = totalDonations > 0 ? Math.round((onlineDonations / totalDonations) * 100) : 0;
    const offlineShare = totalDonations > 0 ? Math.round((offlineDonations / totalDonations) * 100) : 0;

    const deliveryRate =
      cur.receiptsCount > 0
        ? Math.min(100, Math.round((cur.receiptsWithEmail / cur.receiptsCount) * 100))
        : null; // nothing issued in this period

    return {
      totalDonations: {
        amount: totalDonations,
        amountPaise: Math.round(totalDonations * 100),
        formatted: formatIndianRupee(totalDonations),
      },
      totalDonationsDelta: calculateDelta(totalDonations, prev.totalAmount),
      onlineDonations: {
        amount: onlineDonations,
        amountPaise: Math.round(onlineDonations * 100),
        formatted: formatIndianRupee(onlineDonations),
      },
      onlineDonationsShare: onlineShare,
      onlineDonationsDelta: calculateDelta(onlineDonations, prev.onlineAmount),
      offlineDonations: {
        amount: offlineDonations,
        amountPaise: Math.round(offlineDonations * 100),
        formatted: formatIndianRupee(offlineDonations),
      },
      offlineDonationsShare: offlineShare,
      offlineDonationsDelta: calculateDelta(offlineDonations, prev.offlineAmount),
      pendingPayments: {
        amount: pendingCur.amount,
        amountPaise: Math.round(pendingCur.amount * 100),
        formatted: formatIndianRupee(pendingCur.amount),
        count: pendingCur.count,
        delta: calculateDelta(pendingCur.amount, pendingPrev.amount),
      },
      receiptsIssued: {
        count: cur.receiptsCount,
        deliveryRate,
        delta: calculateDelta(cur.receiptsCount, prev.receiptsCount),
      },
      // Spec: keep gross receipts, gateway fees and net amount apart. Net is not a bank balance.
      grossReceived: {
        amountPaise: cur.grossPaise || 0,
        formatted: formatIndianRupee((cur.grossPaise || 0) / 100),
      },
      gatewayFees: {
        amountPaise: cur.feePaise || 0,
        formatted: formatIndianRupee((cur.feePaise || 0) / 100),
      },
      partRefunds: { amountPaise: refundPaise, formatted: formatIndianRupee(refundPaise / 100) },
      netReceived: {
        amountPaise: (cur.grossPaise || 0) - (cur.feePaise || 0) - refundPaise,
        formatted: formatIndianRupee(((cur.grossPaise || 0) - (cur.feePaise || 0) - refundPaise) / 100),
      },
      manualAwaitingApproval: {
        count: awaiting.count,
        amount: awaiting.amount,
        formatted: formatIndianRupee(awaiting.amount),
      },
    };
  }

  /**
   * 2. Donation Trend (6 historical points + breakdown)
   */
  private async getDonationTrends(rangeStart: Date, referenceDate: Date, interval: "daily" | "weekly" | "monthly", scope: Scope, ledgerScope: Scope) {
    // One point per day / week / month across the chosen range (ending today for ranges that run
    // into the future), so changing the period filter changes the chart. Capped at 24 points.
    const MAX_POINTS = 24;
    const trendPoints: Array<{
      label: string;
      start: Date;
      end: Date;
      total: number;
      online: number;
      offline: number;
      corporate: number;
      other: number;
    }> = [];

    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const blank = { total: 0, online: 0, offline: 0, corporate: 0, other: 0 };
    const DAY = 24 * 60 * 60 * 1000;
    const first = new Date(Math.min(rangeStart.getTime(), referenceDate.getTime()));

    // Calendar months and days in India; India has no clock changes, so a day is always 24 hours.
    if (interval === "monthly") {
      const last = istYearMonth(referenceDate);
      const { year, month } = istYearMonth(first);
      for (let i = 0; i <= (last.year - year) * 12 + last.month - month; i++) {
        const start = istMidnight(year, month + i, 1);
        const at = istYearMonth(start);
        const label = year !== last.year ? `${monthNames[at.month]} ${String(at.year).slice(2)}` : monthNames[at.month];
        trendPoints.push({ label, start, end: endOfIstMonth(at.year, at.month), ...blank });
      }
    } else {
      const step = (interval === "weekly" ? 7 : 1) * DAY;
      for (let start = new Date(`${istDay(first)}T00:00:00+05:30`); start <= referenceDate; start = new Date(start.getTime() + step)) {
        const [, mm, dd] = istDay(start).split("-").map(Number);
        trendPoints.push({ label: `${dd} ${monthNames[mm - 1]}`, start, end: new Date(start.getTime() + step - 1), ...blank });
      }
    }
    if (trendPoints.length > MAX_POINTS) trendPoints.splice(0, trendPoints.length - MAX_POINTS);

    const onlineModesRegex = /online|razorpay|upi|card|netbanking/i;

    // One query for all points: bucket by date instead of six separate aggregations.
    const boundaries = [...trendPoints.map((p) => p.start), new Date(trendPoints[trendPoints.length - 1].end.getTime() + 1)];
    const isOnline = { $regexMatch: { input: { $ifNull: ["$paymentMode", ""] }, regex: onlineModesRegex } };
    const buckets: Array<{ _id: Date | string; total: number; online: number; offline: number; corporate: number }> =
      await Donation.aggregate([
        { $match: { ...scope, paymentStatus: RECEIVED, createdAt: { $gte: boundaries[0], $lt: boundaries[boundaries.length - 1] } } },
        {
          $bucket: {
            groupBy: "$createdAt",
            boundaries,
            default: "out",
            output: {
              total: { $sum: "$amount" },
              online: { $sum: { $cond: [isOnline, "$amount", 0] } },
              offline: { $sum: { $cond: [isOnline, 0, "$amount"] } },
              corporate: { $sum: { $cond: [{ $eq: ["$donorType", "Corporate"] }, "$amount", 0] } },
            },
          },
        },
      ]);
    // Money paid out in the same buckets, so income and spend can be charted together.
    const expenseBuckets: Array<{ _id: Date | string; paise: number }> = await LedgerEntry.aggregate([
      { $match: { ...ledgerScope, ...SPENT, effectiveDate: { $gte: boundaries[0], $lt: boundaries[boundaries.length - 1] } } },
      { $bucket: { groupBy: "$effectiveDate", boundaries, default: "out", output: { paise: signedPaise("debit") } } },
    ]);
    const byStart = new Map(buckets.filter((b) => b._id instanceof Date).map((b) => [(b._id as Date).getTime(), b]));
    const expenseByStart = new Map(
      expenseBuckets.filter((b) => b._id instanceof Date).map((b) => [(b._id as Date).getTime(), Math.round(b.paise / 100)])
    );
    const data = trendPoints.map((pt) => {
      const b = byStart.get(pt.start.getTime());
      const total = b?.total || 0;
      const online = b?.online || 0;
      const offline = b?.offline || 0;
      return {
        label: pt.label,
        total,
        online,
        offline,
        corporate: b?.corporate || 0,
        other: Math.max(0, total - online - offline),
        expenses: expenseByStart.get(pt.start.getTime()) || 0,
      };
    });

    // Summary calculations across the 6 points
    const sumTotal = data.reduce((acc, curr) => acc + curr.total, 0);
    const sumOnline = data.reduce((acc, curr) => acc + curr.online, 0);
    const sumOffline = data.reduce((acc, curr) => acc + curr.offline, 0);
    const sumCorporate = data.reduce((acc, curr) => acc + curr.corporate, 0);
    const sumOther = data.reduce((acc, curr) => acc + curr.other, 0);

    const latestMonthTotal = data[data.length - 1]?.total || 0;
    const prevMonthTotal = data[data.length - 2]?.total || 0;
    const growthPercentage = calculateDelta(latestMonthTotal, prevMonthTotal);

    const onlineShare = sumTotal > 0 ? Math.round((sumOnline / sumTotal) * 100) : 0;
    const offlineShare = sumTotal > 0 ? Math.round((sumOffline / sumTotal) * 100) : 0;
    const corporateShare = sumTotal > 0 ? Math.round((sumCorporate / sumTotal) * 100) : 0;
    const otherShare = sumTotal > 0 ? Math.round((sumOther / sumTotal) * 100) : 0;

    return {
      data,
      summary: {
        total: sumTotal,
        growthPercentage,
        breakdown: {
          online: onlineShare,
          offline: offlineShare,
          corporate: corporateShare,
          other: otherShare,
        },
      },
    };
  }

  /**
   * 3. Donations by Category (Donut Chart)
   */
  private async getDonationsByCategory(startDate: Date, endDate: Date, scope: Scope) {
    // Grouped in the database: one small result row per work area instead of every donation.
    const rows: Array<{ _id: string | null; amount: number }> = await Donation.aggregate([
      { $match: { ...scope, paymentStatus: RECEIVED, createdAt: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: "$workAreaId", amount: { $sum: "$amount" } } },
    ]);

    const palette = ["#3b82f6", "#0ea5e9", "#ec4899", "#06b6d4", "#6366f1", "#84cc16", "#10b981", "#f97316", "#8b5cf6"];
    const areas = [...WORK_AREAS, GENERAL_FUND];
    const totals = new Map<string, number>();
    let grandTotal = 0;
    for (const r of rows) {
      const code = normalizeWorkArea(r._id);
      const amt = Number(r.amount) || 0;
      totals.set(code, (totals.get(code) || 0) + amt);
      grandTotal += amt;
    }

    const categories = areas
      .map((area, idx) => {
        const amount = totals.get(area.code) || 0;
        return {
          code: area.code,
          name: area.name,
          amount,
          percentage: grandTotal > 0 ? Math.round((amount / grandTotal) * 100) : 0,
          color: palette[idx % palette.length],
        };
      })
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    return { total: grandTotal, categories };
  }

  /**
   * 4. Recent Transactions Table
   */
  private async getRecentTransactions(limit: number, scope: Scope) {
    const transactions: any[] = await Donation.find(scope)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return transactions.map((t) => ({
      id: String(t._id),
      receiptNo: t.receiptNo,
      date: istDay(t.createdAt),
      donorName: t.donorName,
      amount: t.amount,
      formattedAmount: formatIndianRupee(t.amount),
      paymentMethod: t.paymentMode || "Online",
      status: t.paymentStatus,
    }));
  }

  /**
   * 5. Expense Summary
   */
  private async getExpenseSummary(startDate: Date, endDate: Date, ledgerScope: Scope) {
    const rows: Array<{ _id: string; totalPaise: number }> = await LedgerEntry.aggregate([
      { $match: { ...ledgerScope, ...SPENT, effectiveDate: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: "$head", totalPaise: signedPaise("debit") } },
    ]);
    // A reversal is named "Reversal of <head> (<voucher>)" and lowers that head.
    const byHead = new Map<string, number>();
    for (const row of rows) {
      const head = String(row._id || "").replace(/^Reversal of (.+) \([^()]*\)$/, "$1");
      byHead.set(head, (byHead.get(head) || 0) + row.totalPaise);
    }
    const expenses = [...byHead].map(([_id, totalPaise]) => ({ _id, totalPaise }));

    const totalPaise = expenses.reduce((acc, curr) => acc + (curr.totalPaise || 0), 0);
    const totalExpenses = Math.round(totalPaise / 100);

    const headNames = new Map(EXPENSE_HEADS.map((h) => [h.code, h.name]));
    const colors = ["#3b82f6", "#a855f7", "#f59e0b", "#06b6d4", "#10b981"];
    const sorted = [...expenses]
      .map((e) => ({ head: headNames.get(e._id) || e._id || "Unclassified", amount: Math.round((e.totalPaise || 0) / 100) }))
      .filter((e) => e.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    const top = sorted.slice(0, 5);
    const restAmount = sorted.slice(5).reduce((t, e) => t + e.amount, 0);
    const mappedCategories = [
      ...top.map((e, idx) => ({ ...e, color: colors[idx] })),
      ...(restAmount > 0 ? [{ head: "Others", amount: restAmount, color: "#64748b" }] : []),
    ].map((e) => ({ ...e, percentage: totalExpenses > 0 ? Math.round((e.amount / totalExpenses) * 100) : 0 }));

    return {
      totalExpenses,
      formattedTotal: formatIndianRupee(totalExpenses),
      categories: mappedCategories,
    };
  }

  /**
   * 6. Monthly Financial Summary (Income vs Expense vs Net)
   */
  private async getMonthlyFinancialSummary(
    startDate: Date,
    endDate: Date,
    prevStartDate: Date,
    prevEndDate: Date,
    scope: Scope,
    ledgerScope: Scope
  ) {
    const received = (from: Date, to: Date) =>
      Donation.aggregate([
        { $match: { ...scope, paymentStatus: RECEIVED, createdAt: { $gte: from, $lte: to } } },
        // What a donor got back does not count; a fully refunded donation is not in the list at all.
        {
          $lookup: {
            from: Refund.collection.name,
            localField: "_id",
            foreignField: "donationId",
            as: "back",
            pipeline: [{ $match: { status: { $in: ["processed", "approved"] } } }, { $project: { amountPaise: 1 } }],
          },
        },
        { $group: { _id: null, total: { $sum: { $subtract: ["$amount", { $divide: [{ $sum: "$back.amountPaise" }, 100] }] } } } },
      ]);
    const fees = (from: Date, to: Date) =>
      LedgerEntry.aggregate([
        { $match: { ...ledgerScope, sourceType: "member", effectiveDate: { $gte: from, $lte: to } } },
        { $group: { _id: null, paise: { $sum: { $cond: [{ $eq: ["$direction", "credit"] }, "$amountPaise", { $multiply: ["$amountPaise", -1] }] } } } },
      ]);
    const spent = (from: Date, to: Date) =>
      LedgerEntry.aggregate([
        { $match: { ...ledgerScope, ...SPENT, effectiveDate: { $gte: from, $lte: to } } },
        { $group: { _id: null, totalPaise: signedPaise("debit") } },
      ]);
    const [curGifts, prevGifts, curFees, prevFees, currentExpenses, prevExpenses] = await Promise.all([
      received(startDate, endDate),
      received(prevStartDate, prevEndDate),
      fees(startDate, endDate),
      fees(prevStartDate, prevEndDate),
      spent(startDate, endDate),
      spent(prevStartDate, prevEndDate),
    ]);

    const membershipFees = Math.round((curFees[0]?.paise || 0) / 100);
    const income = Math.round(curGifts[0]?.total || 0) + membershipFees;
    const prevIncome = Math.round((prevGifts[0]?.total || 0) + (prevFees[0]?.paise || 0) / 100);
    const expenses = Math.round((currentExpenses[0]?.totalPaise || 0) / 100);
    const prevExpense = Math.round((prevExpenses[0]?.totalPaise || 0) / 100);

    const netBalance = income - expenses;

    return {
      income,
      formattedIncome: formatIndianRupee(income),
      membershipFees,
      incomeDelta: calculateDelta(income, prevIncome),
      expenses,
      formattedExpenses: formatIndianRupee(expenses),
      expenseDelta: calculateDelta(expenses, prevExpense),
      netBalance,
      formattedNetBalance: formatIndianRupee(netBalance),
    };
  }

  /** Progress reports approved most recently. */
  private async getRecentProgrammeUpdates(scope: Scope) {
    const updates: any[] = await ProgrammeUpdate.find({ ...programmeScope(scope).updates, status: "approved", supersededAt: { $exists: false } })
      .sort({ reviewedAt: -1 })
      .limit(5)
      .select("initiativeId sectorCode periodFrom periodTo beneficiariesReached progressPct isPublic reviewedAt")
      .populate("initiativeId", "title publicationStatus")
      .lean();
    return updates.map((u) => ({
      id: String(u._id),
      title: u.initiativeId?.title || "Initiative",
      workArea: workAreaName(normalizeWorkArea(u.sectorCode)),
      periodFrom: u.periodFrom,
      periodTo: u.periodTo,
      reached: u.beneficiariesReached || 0,
      progressPct: u.progressPct,
      onWebsite: Boolean(u.isPublic && u.initiativeId?.publicationStatus === "published"),
      approvedAt: u.reviewedAt,
    }));
  }

  /**
   * 7. Recent Business Activity Feed
   */
  private async getRecentActivity(limit = 6) {
    const activities: Array<{
      id: string;
      type: string;
      title: string;
      description: string;
      timestamp: Date;
      icon: string;
      status: string;
    }> = [];

    // 1. Recent Donations
    const recentDonations: any[] = await Donation.find({ paymentStatus: "Success" })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();

    for (const d of recentDonations) {
      const dCreatedAt = new Date(d.createdAt);
      activities.push({
        id: `act-don-${d._id}`,
        type: "donation",
        title: "Donation received",
        description: `${formatIndianRupee(d.amount)} from ${d.donorName}`,
        timestamp: dCreatedAt,
        icon: "heart",
        status: "received",
      });

      if (d.receiptNo) {
        activities.push({
          id: `act-rcpt-${d._id}`,
          type: "receipt",
          title: "Receipt issued",
          description: `#${d.receiptNo}`,
          timestamp: new Date(dCreatedAt.getTime() + 1000), // Slightly after receipt
          icon: "file-text",
          status: "issued",
        });
      }
    }

    // 2. Recent Expenses
    const recentExpenses: any[] = await Expense.find({ status: "approved" })
      .sort({ updatedAt: -1 })
      .limit(2)
      .lean();

    for (const e of recentExpenses) {
      activities.push({
        id: `act-exp-${e._id}`,
        type: "expense",
        title: "Expense approved",
        description: `${e.head} - ${formatIndianRupee(Math.round(e.amountPaise / 100))}`,
        timestamp: new Date(e.updatedAt),
        icon: "receipt",
        status: "approved",
      });
    }

    // 3. Recent Bank Reconciliations
    const recentReconciled: any[] = await BankStatementLine.find({ matchStatus: "matched" })
      .sort({ updatedAt: -1 })
      .limit(1)
      .lean();

    for (const r of recentReconciled) {
      activities.push({
        id: `act-rec-${r._id}`,
        type: "reconciliation",
        title: "Reconciliation completed",
        description: `Bank - ${r.narration ? r.narration.slice(0, 20) : "Statement"}`,
        timestamp: new Date(r.updatedAt),
        icon: "refresh",
        status: "completed",
      });
    }

    // 4. Recent Refunds
    const recentRefunds: any[] = await Refund.find({ status: "processed" })
      .sort({ updatedAt: -1 })
      .limit(1)
      .lean();

    for (const ref of recentRefunds) {
      activities.push({
        id: `act-ref-${ref._id}`,
        type: "refund",
        title: "Refund processed",
        description: `${formatIndianRupee(Math.round(ref.amountPaise / 100))} (${ref.reason})`,
        timestamp: new Date(ref.updatedAt),
        icon: "rotate-ccw",
        status: "processed",
      });
    }

    // Sort all gathered activities by timestamp descending
    activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // Shape expected by the CMS feed: icon keys heart/card/receipt/expense/sync + colour.
    const look: Record<string, { icon: string; color: string }> = {
      donation: { icon: "heart", color: "emerald" },
      receipt: { icon: "receipt", color: "teal" },
      expense: { icon: "expense", color: "amber" },
      reconciliation: { icon: "sync", color: "blue" },
      refund: { icon: "card", color: "rose" },
    };
    return activities.slice(0, limit).map((act) => ({
      id: act.id,
      type: act.type,
      title: act.title,
      subtitle: act.description,
      timeAgo: formatRelativeTime(act.timestamp),
      timestamp: act.timestamp.toISOString(),
      icon: look[act.type]?.icon || "card",
      color: look[act.type]?.color || "purple",
      status: act.status,
    }));
  }
}

export const financeDashboardService = new FinanceDashboardService();
