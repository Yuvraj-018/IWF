import PDFDocument from "pdfkit";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";
import { Budget } from "../models/Budget.js";
import { Refund } from "../models/Refund.js";
import { ProgrammeInitiative } from "../models/ProgrammeInitiative.js";
import {
  OFFICES,
  WORK_AREAS,
  expenseHeadName,
  incomeHeadName,
  inferIncomeHead,
  isIncomeHead,
  normalizeWorkArea,
  workAreaName,
  workAreaValues,
} from "../config/financeTaxonomy.js";
import { getCurrentFinancialYear } from "../utils/idGenerator.js";
import { isValidPan } from "../utils/pan.js";
import { getOrgProfile } from "./orgProfile.js";
import { csvCell } from "../utils/csv.js";
import { istDay } from "../utils/dateUtils.js";

export interface ReportFilterParams {
  fy?: string;
  from?: Date;
  to?: Date;
  workAreaId?: string;
  initiativeId?: string;
  office?: string;
}

export interface Register80GParams extends ReportFilterParams {
  /** Certificate given to the donor or not. Leave out for both. */
  certificate?: "issued" | "pending";
  /** "missing": only donations without a valid PAN. */
  pan?: "missing" | "valid";
  search?: string;
  /** Donations whose donor did not ask for 80G, so that a PAN sent later can be added. */
  notAsked?: boolean;
  /** Hide most of each PAN, for staff who may see donations but not donor details. */
  maskPan?: boolean;
}

/** Donations that count for 80G: money received and kept, and approved when entered by hand. */
export const RECEIVED_DONATION: Record<string, any> = {
  paymentStatus: { $in: ["Success", "Partially Refunded"] },
  approvalStatus: { $nin: ["submitted", "rejected"] },
};

/** Ledger entries that are income. A reversed expense or a refund that came back is not income. */
export const INCOME_TYPES = ["donation", "manual_income", "membership_fee"];

/** First and last moment (India time) of a financial year such as "2026-27". */
export function financialYearRange(fy: string): { from: Date; to: Date } | null {
  const start = /^(\d{4})-\d{2}$/.exec(fy)?.[1];
  if (!start) return null;
  return { from: new Date(`${start}-04-01T00:00:00+05:30`), to: new Date(`${Number(start) + 1}-03-31T23:59:59.999+05:30`) };
}

const rupees = (paise: number) => Math.round(paise) / 100;
const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** Adds entries whose direction is the normal one and takes away the ones that undo it. */
export const signedPaise = (direction: "credit" | "debit") => ({
  $sum: { $cond: [{ $eq: ["$direction", direction] }, "$amountPaise", { $multiply: ["$amountPaise", -1] }] },
});

/**
 * Money spent: the ledger's expense entries, dated on the day of payment, less the ones reversed. The dashboard,
 * budgets and reports all count with this, so an expense never lands in two different months.
 */
export const SPENT = { sourceType: "expense", type: { $in: ["expense", "reversal"] } };

/**
 * Vouchers still to be paid at the end of a period: approved, billed by then and not paid by then. A bill of
 * 28 March paid on 3 April is still to be paid on 31 March, and spent in April.
 */
export function payableAt(to?: Date): Record<string, any> {
  const unpaid = { "payment.status": { $ne: "paid" } };
  return { status: "approved", ...(to ? { date: { $lte: to }, $or: [unpaid, { "payment.date": { $gt: to } }] } : unpaid) };
}

/** Spending of a financial year for each work area, in paise. */
export async function yearSpend(fy: string): Promise<Map<string, number>> {
  const rows = await LedgerEntry.aggregate([{ $match: { fy, ...SPENT } }, { $group: { _id: "$workAreaId", paise: signedPaise("debit") } }]);
  const spent = new Map<string, number>();
  for (const s of rows) spent.set(normalizeWorkArea(s._id), (spent.get(normalizeWorkArea(s._id)) || 0) + s.paise);
  return spent;
}

function dateFilter(params: ReportFilterParams): { $gte?: Date; $lte?: Date } | null {
  if (!params.from && !params.to) return null;
  return { ...(params.from ? { $gte: params.from } : {}), ...(params.to ? { $lte: params.to } : {}) };
}

/** Work area, initiative and office, as stored on donations and expenses. */
export function scopeMatch(params: Pick<ReportFilterParams, "workAreaId" | "initiativeId" | "office">): Record<string, any> {
  return {
    ...(params.workAreaId ? { workAreaId: { $in: workAreaValues(params.workAreaId) } } : {}),
    ...(params.initiativeId ? { initiativeId: params.initiativeId } : {}),
    ...(params.office ? { office: params.office } : {}),
  };
}

/** The same choice for ledger entries. They have no office, so it is read from the records they came from. */
export async function ledgerMatch(params: ReportFilterParams): Promise<Record<string, any>> {
  const { office, ...rest } = params;
  const dates = dateFilter(params);
  const match: Record<string, any> = {
    ...scopeMatch({ workAreaId: rest.workAreaId, initiativeId: rest.initiativeId }),
    ...(params.fy ? { fy: params.fy } : {}),
    ...(dates ? { effectiveDate: dates } : {}),
  };
  if (office) {
    const donations = await Donation.distinct("_id", { office });
    const [expenses, refunds] = await Promise.all([
      Expense.distinct("_id", { office }),
      Refund.distinct("_id", { donationId: { $in: donations } }),
    ]);
    match.sourceId = { $in: [...donations, ...expenses, ...refunds] };
  }
  return match;
}

/** The chosen filters in words, printed on the report. */
async function filterLabels(params: ReportFilterParams): Promise<string[]> {
  const initiative = params.initiativeId ? (await initiativeNames([params.initiativeId])).get(params.initiativeId) : "";
  return [
    params.workAreaId ? workAreaName(normalizeWorkArea(params.workAreaId)) : "",
    initiative || "",
    params.office ? OFFICES.find((o) => o.code === params.office)?.name || params.office : "",
  ].filter(Boolean);
}

/** Titles of initiatives. Old expenses carry a typed name instead of an id; that name is shown as it is. */
async function initiativeNames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map(ids.map((id) => [id, id]));
  const known = await ProgrammeInitiative.find({ _id: { $in: ids.filter((id) => /^[0-9a-f]{24}$/i.test(id)) } }).select("title").lean();
  for (const i of known) names.set(String(i._id), i.title);
  return names;
}

function paymentSource(method: string): string {
  if (/online|upi|razorpay/i.test(method)) return "Online";
  if (/bank|transfer|neft|rtgs/i.test(method)) return "Bank Transfer";
  if (/cash/i.test(method)) return "Cash";
  if (/cheque/i.test(method)) return "Cheque";
  return "Other";
}

/**
 * 1. Income by source, head and period. Refunds are shown apart, never taken out of a source silently.
 */
export async function generateIncomeBySourceReport(params: ReportFilterParams) {
  const match = await ledgerMatch(params);
  const [rows, refundRows, filterText] = await Promise.all([
    LedgerEntry.aggregate([
      { $match: { ...match, direction: "credit", type: { $in: INCOME_TYPES } } },
      { $lookup: { from: Donation.collection.name, localField: "sourceId", foreignField: "_id", as: "d", pipeline: [{ $project: { incomeHead: 1, donorType: 1, financialType: 1 } }] } },
      { $set: { d: { $first: "$d" } } },
      {
        $group: {
          _id: {
            month: "$month",
            method: "$paymentMethod",
            type: "$type",
            head: "$head",
            incomeHead: "$d.incomeHead",
            donorType: "$d.donorType",
            financialType: "$d.financialType",
          },
          count: { $sum: 1 },
          paise: { $sum: "$amountPaise" },
        },
      },
    ]),
    LedgerEntry.aggregate([{ $match: { ...match, type: "refund" } }, { $group: { _id: null, paise: signedPaise("debit") } }]),
    filterLabels(params),
  ]);

  const sources = new Map(["Online", "Bank Transfer", "Cash", "Cheque", "Other"].map((s) => [s, { count: 0, paise: 0 }]));
  const heads = new Map<string, { count: number; paise: number }>();
  const months = new Map<string, number>();
  let totalPaise = 0;
  let totalCount = 0;
  const add = (map: Map<string, { count: number; paise: number }>, key: string, row: any) => {
    const sum = map.get(key) || { count: 0, paise: 0 };
    map.set(key, { count: sum.count + row.count, paise: sum.paise + row.paise });
  };
  for (const row of rows) {
    const k = row._id;
    totalPaise += row.paise;
    totalCount += row.count;
    add(sources, paymentSource(k.method || ""), row);
    const head =
      k.incomeHead ||
      (isIncomeHead(k.head) ? k.head : inferIncomeHead({ donorType: k.donorType, financialType: k.financialType || k.head, isMembership: k.type === "membership_fee" }));
    add(heads, head, row);
    months.set(k.month || "Unknown", (months.get(k.month || "Unknown") || 0) + row.paise);
  }
  const refundPaise = refundRows[0]?.paise || 0;

  return {
    reportType: "Income by Source & Period",
    period: { fy: params.fy || "All Years", from: params.from, to: params.to },
    fy: params.fy,
    filterText,
    totalIncomeRupees: rupees(totalPaise),
    refundsRupees: rupees(refundPaise),
    netIncomeRupees: rupees(totalPaise - refundPaise),
    totalTransactionsCount: totalCount,
    sources: [...sources].map(([source, d]) => ({ source, count: d.count, amountRupees: rupees(d.paise), percentage: share(d.paise, totalPaise) })),
    heads: [...heads]
      .sort((a, b) => b[1].paise - a[1].paise)
      .map(([code, d]) => ({ code, name: incomeHeadName(code) || code, count: d.count, amountRupees: rupees(d.paise), percentage: share(d.paise, totalPaise) })),
    monthlyTrend: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, paise]) => ({ month, amountRupees: rupees(paise) })),
  };
}

/**
 * 2. Expenditure by work area and initiative. Money paid out and money only approved are kept apart:
 * paid counts on the payment date, a commitment is what was still to be paid when the period ended.
 */
export async function generateExpenditureBySectorReport(params: ReportFilterParams) {
  const range = params.fy ? financialYearRange(params.fy) : null;
  const to = params.to || range?.to;
  const dates = dateFilter({ from: params.from || range?.from, to });
  const isPaid = { $eq: ["$payment.status", "paid"] };
  const [rows, filterText] = await Promise.all([
    Expense.aggregate([
      {
        $match: {
          ...scopeMatch(params),
          status: "approved",
          ...(dates
            ? { $or: [{ "payment.status": "paid", "payment.date": dates }, payableAt(to)] }
            : {}),
        },
      },
      {
        $group: {
          _id: { area: "$workAreaId", initiative: "$initiativeId", head: "$head", paid: to ? { $and: [isPaid, { $lte: ["$payment.date", to] }] } : isPaid },
          count: { $sum: 1 },
          paise: { $sum: "$amountPaise" },
        },
      },
    ]),
    filterLabels(params),
  ]);

  interface Sum { count: number; paid: number; committed: number }
  const blank = (): Sum => ({ count: 0, paid: 0, committed: 0 });
  const add = (map: Map<string, Sum>, key: string, row: any) => {
    const sum = map.get(key) || blank();
    sum.count += row.count;
    sum[row._id.paid ? "paid" : "committed"] += row.paise;
    map.set(key, sum);
  };
  const areas = new Map<string, Sum>();
  const areaHeads = new Map<string, Map<string, Sum>>();
  const initiatives = new Map<string, Sum>();
  const total = blank();
  for (const row of rows) {
    const code = normalizeWorkArea(row._id.area);
    add(areas, code, row);
    if (!areaHeads.has(code)) areaHeads.set(code, new Map());
    add(areaHeads.get(code)!, row._id.head || "", row);
    add(initiatives, `${code}|${row._id.initiative || ""}`, row);
    total.count += row.count;
    total[row._id.paid ? "paid" : "committed"] += row.paise;
  }
  const names = await initiativeNames([...initiatives.keys()].map((k) => k.slice(k.indexOf("|") + 1)).filter(Boolean));
  const money = (s: Sum) => ({ voucherCount: s.count, spentRupees: rupees(s.paid), committedRupees: rupees(s.committed) });

  return {
    reportType: "Expenditure by Work Area & Initiative",
    fy: params.fy,
    period: { fy: params.fy, from: params.from, to: params.to },
    filterText,
    totalExpenditureRupees: rupees(total.paid),
    committedRupees: rupees(total.committed),
    totalVouchersCount: total.count,
    sectors: [...areas]
      .sort((a, b) => b[1].paid - a[1].paid || b[1].committed - a[1].committed)
      .map(([code, s]) => ({
        code,
        name: workAreaName(code),
        ...money(s),
        percentage: share(s.paid, total.paid),
        heads: [...areaHeads.get(code)!].map(([head, h]) => ({ head: expenseHeadName(head), amountRupees: rupees(h.paid + h.committed) })),
      })),
    initiatives: [...initiatives]
      .sort((a, b) => b[1].paid - a[1].paid || b[1].committed - a[1].committed)
      .map(([key, s]) => {
        const [code, ...rest] = key.split("|");
        const id = rest.join("|");
        return { code, sector: workAreaName(code), name: id ? names.get(id) || id : "Not tied to an initiative", ...money(s) };
      }),
  };
}

/**
 * 3. Income and expenditure from the ledger: refunds lower income, reversed expenses lower expenditure.
 */
export async function generateIncomeVsExpenditureReport(params: ReportFilterParams) {
  const match = await ledgerMatch(params);
  const [rows, filterText] = await Promise.all([
    LedgerEntry.aggregate([
      { $match: { ...match, type: { $in: [...INCOME_TYPES, "refund", "expense", "reversal"] } } },
      { $group: { _id: { month: "$month", type: "$type", direction: "$direction" }, paise: { $sum: "$amountPaise" } } },
    ]),
    filterLabels(params),
  ]);

  const months = new Map<string, { income: number; refunds: number; expense: number }>();
  const total = { income: 0, refunds: 0, expense: 0 };
  for (const { _id: k, paise } of rows) {
    const isIncome = INCOME_TYPES.includes(k.type);
    const kind = isIncome ? "income" : k.type === "refund" ? "refunds" : "expense";
    const value = k.direction === (isIncome ? "credit" : "debit") ? paise : -paise;
    const month = months.get(k.month || "Unknown") || { income: 0, refunds: 0, expense: 0 };
    month[kind] += value;
    total[kind] += value;
    months.set(k.month || "Unknown", month);
  }
  const line = (s: typeof total) => ({
    incomeRupees: rupees(s.income),
    refundsRupees: rupees(s.refunds),
    expenseRupees: rupees(s.expense),
    netSurplusRupees: rupees(s.income - s.refunds - s.expense),
  });

  return {
    reportType: "Income vs Expenditure Statement",
    fy: params.fy || (params.from || params.to ? "" : "All Years"),
    period: { from: params.from, to: params.to },
    filterText,
    totalIncomeRupees: rupees(total.income),
    refundsRupees: rupees(total.refunds),
    totalExpenditureRupees: rupees(total.expense),
    netSurplusRupees: rupees(total.income - total.refunds - total.expense),
    surplusMarginPercentage: share(total.income - total.refunds - total.expense, total.income),
    monthlyBreakdown: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, s]) => ({ month, ...line(s) })),
  };
}

/**
 * 4. Budget against what was really paid in the year (less reversed expenses).
 */
export async function generateBudgetVarianceReport(fy: string = getCurrentFinancialYear()) {
  const [budgets, spent] = await Promise.all([Budget.find({ fy }).lean(), yearSpend(fy)]);
  const allocated = new Map<string, number>();
  for (const b of budgets) allocated.set(normalizeWorkArea(b.workAreaId), (allocated.get(normalizeWorkArea(b.workAreaId)) || 0) + b.allocatedPaise);

  let totalAllocatedPaise = 0;
  let totalSpentPaise = 0;
  const codes = [...WORK_AREAS.map((w) => w.code), ...(allocated.has("GEN") || spent.has("GEN") ? ["GEN"] : [])];
  const sectors = codes.map((code) => {
    const allocatedPaise = allocated.get(code) || 0;
    const spentPaise = spent.get(code) || 0;
    totalAllocatedPaise += allocatedPaise;
    totalSpentPaise += spentPaise;
    const used = share(spentPaise, allocatedPaise);
    return {
      workAreaId: code,
      name: workAreaName(code),
      allocatedRupees: rupees(allocatedPaise),
      spentRupees: rupees(spentPaise),
      remainingRupees: rupees(allocatedPaise - spentPaise),
      utilizationPercentage: used,
      status: !allocatedPaise ? "no_budget" : used > 100 ? "over_budget" : used >= 85 ? "near_limit" : "within_budget",
    };
  });

  return {
    reportType: "Budget vs Actual Variance Report",
    fy,
    totalAllocatedRupees: rupees(totalAllocatedPaise),
    totalSpentRupees: rupees(totalSpentPaise),
    remainingBalanceRupees: rupees(totalAllocatedPaise - totalSpentPaise),
    overallUtilizationPercentage: share(totalSpentPaise, totalAllocatedPaise),
    sectors: sectors.sort((a, b) => b.allocatedRupees - a.allocatedRupees || b.spentRupees - a.spentRupees),
  };
}

/**
 * 5. Statutory 80G Tax Exemption Register
 *
 * Donations for which a tax receipt was asked and the money was received and kept: unfinished, unapproved
 * and fully refunded ones are left out, partly refunded ones count with what is left. A donation without a
 * valid PAN is listed but not added up, because it cannot be reported for 80G.
 *
 * The counts (issued, pending, PAN missing) cover the whole period; the rows and the eligible total follow
 * the certificate, PAN and search filters.
 */
export async function generateTax80GRegister(params: Register80GParams) {
  const query: any = { ...RECEIVED_DONATION, taxExemption: params.notAsked ? { $ne: true } : true };

  const range = params.from || params.to ? { from: params.from, to: params.to } : params.fy ? financialYearRange(params.fy) : null;
  if (range) {
    const between = { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) };
    // Cash and cheques entered later belong to the day they were received.
    query.$or = [{ receivedDate: between }, { receivedDate: null, createdAt: between }];
  }

  const org = await getOrgProfile();
  const donations = await Donation.find(query).sort({ createdAt: -1 }).lean();
  const partly = donations.filter((d) => d.paymentStatus === "Partially Refunded").map((d) => d._id);
  const refunded = new Map<string, number>();
  if (partly.length) {
    for (const r of await Refund.find({ donationId: { $in: partly }, status: { $in: ["processed", "approved"] } })) {
      refunded.set(String(r.donationId), (refunded.get(String(r.donationId)) || 0) + r.amountPaise);
    }
  }

  const all = donations.map((d) => {
    const paise = (d.amountPaise || Math.round((d.amount || 0) * 100)) - (refunded.get(String(d._id)) || 0);
    const hasPan = isValidPan(d.pan);
    const typedPan = String(d.pan || "").trim().toUpperCase();
    const shownPan = params.maskPan && typedPan ? `${typedPan.slice(0, 2)}******${typedPan.slice(-2)}` : typedPan;
    const cert = d.certificate80G;

    return {
      id: String(d._id),
      receiptNo: d.receiptNo,
      date: d.receivedDate || d.createdAt,
      donorName: d.donorName,
      email: d.email,
      phone: [d.countryCode, d.phone].filter(Boolean).join(" "),
      pan: hasPan ? shownPan : typedPan ? `${shownPan} (not valid)` : "PAN missing",
      panValid: hasPan,
      donorType: d.donorType || "Individual",
      amountRupees: paise / 100,
      financialType: d.financialType,
      paymentMode: d.paymentMode,
      paymentStatus: d.paymentStatus,
      address: [d.address, d.city, d.state, d.pincode].filter(Boolean).join(", ") || "India",
      certificateStatus: cert?.issuedOn ? ("Issued" as const) : ("Pending" as const),
      certificateNumber: cert?.number || "",
      certificateDate: cert?.issuedOn ? istDay(cert.issuedOn) : "",
      certificateBy: cert?.by || "",
    };
  });

  const needle = (params.search || "").trim().toLowerCase();
  const records = all.filter(
    (r) =>
      (!params.certificate || (params.certificate === "issued") === (r.certificateStatus === "Issued")) &&
      (!params.pan || (params.pan === "valid") === r.panValid) &&
      (!needle || [r.donorName, r.receiptNo, r.email, r.phone, r.pan, r.certificateNumber].some((v) => String(v).toLowerCase().includes(needle)))
  );
  const eligible = records.filter((r) => r.panValid);
  const issued = all.filter((r) => r.certificateStatus === "Issued");
  const pending = all.filter((r) => r.certificateStatus === "Pending");
  const rupees = (rows: typeof all) => Math.round(rows.reduce((sum, r) => sum + r.amountRupees * 100, 0)) / 100;

  return {
    reportType: "Statutory 80G Tax Exemption Register",
    fy: params.from || params.to ? undefined : params.fy,
    institution: {
      name: org.name,
      pan: org.pan,
      reg80G: org.approval80G,
    },
    period: range ? { from: range.from ? istDay(range.from) : "", to: range.to ? istDay(range.to) : "" } : undefined,
    filters: { certificate: params.certificate, pan: params.pan },
    totalEligibleDonationsCount: eligible.length,
    totalEligibleAmountRupees: rupees(eligible),
    missingPanCount: records.length - eligible.length,
    summary: {
      total: all.length,
      totalRupees: rupees(all),
      issued: issued.length,
      issuedRupees: rupees(issued),
      pending: pending.length,
      pendingRupees: rupees(pending),
      missingPan: all.filter((r) => !r.panValid).length,
    },
    records,
  };
}

/**
 * Generate CSV export text for any report
 */
export function generateReportCSV(reportData: any): string {
  if (reportData.records) {
    const header =
      "Receipt No,Date,Donor Name,PAN,Donor Type,Amount (INR),Cause,Payment Mode,Status,Address,Email,Phone," +
      "80G Certificate,Certificate No,Certificate Date,Section,80G Registration No\n";
    const rows = reportData.records
      .map((r: any) =>
        [
          r.receiptNo,
          istDay(r.date),
          r.donorName,
          r.pan,
          r.donorType,
          r.amountRupees,
          r.financialType,
          r.paymentMode,
          r.paymentStatus,
          r.address,
          r.email,
          r.phone ? `(${r.phone})` : "", // brackets keep Excel from reading +91 as a formula
          r.certificateStatus,
          r.certificateNumber,
          r.certificateDate,
          "80G",
          reportData.institution?.reg80G,
        ]
          .map(csvCell)
          .join(",")
      )
      .join("\n");
    return header + rows;
  }
  // Every table of the report below each other, with its name when there is more than one.
  const tables = reportTables(reportData);
  return tables
    .map(({ title, rows, columns }) =>
      [
        ...(tables.length > 1 ? [csvCell(title)] : []),
        columns.map((c) => csvCell(c.csvTitle || c.title)).join(","),
        ...rows.map((row, i) => columns.map((c) => csvCell(c.raw ? c.raw(row) : c.value(row, i))).join(",")),
      ].join("\n")
    )
    .join("\n\n");
}

// The PDF's built-in font has no rupee sign.
const money = (n: unknown) => `Rs. ${Number(n || 0).toLocaleString("en-IN")}`;
const indianDate = (d: unknown) => new Date(d as string).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });

interface ReportColumn {
  title: string;
  /** Title in the Excel/CSV file, where the figures stand alone. */
  csvTitle?: string;
  width: number;
  right?: boolean;
  value: (row: any, index: number) => string;
  /** The plain figure for Excel. */
  raw?: (row: any) => number;
}

interface ReportTable {
  title: string;
  rows: any[];
  columns: ReportColumn[];
}

const textColumn = (title: string, width: number, value: ReportColumn["value"]): ReportColumn => ({ title, width, value });
const moneyColumn = (title: string, width: number, key: string): ReportColumn => ({
  title,
  csvTitle: `${title} (INR)`,
  width,
  right: true,
  value: (r) => money(r[key]),
  raw: (r) => Number(r[key] || 0),
});
const countColumn = (title: string, width: number, key: string, unit = ""): ReportColumn => ({
  title,
  csvTitle: unit ? `${title} ${unit}` : title,
  width,
  right: true,
  value: (r) => `${r[key] || 0}${unit}`,
  raw: (r) => Number(r[key] || 0),
});

/** The tables of a report. Widths add up to 515 (A4 without its margins). */
function reportTables(report: any): ReportTable[] {
  if (report.records) {
    return [
      {
        title: "Donations",
        rows: report.records,
        columns: [
          textColumn("No.", 30, (_r, i) => String(i + 1)),
          textColumn("Receipt No.", 92, (r) => r.receiptNo),
          textColumn("Date", 58, (r) => indianDate(r.date)),
          textColumn("Donor", 120, (r) => r.donorName),
          textColumn("PAN", 75, (r) => r.pan),
          moneyColumn("Amount", 75, "amountRupees"),
          textColumn("Certificate", 65, (r) => r.certificateStatus),
        ],
      },
    ];
  }
  if (report.totalAllocatedRupees !== undefined) {
    return [
      {
        title: "Work areas",
        rows: report.sectors,
        columns: [
          textColumn("Work area", 185, (r) => r.name),
          moneyColumn("Budget", 90, "allocatedRupees"),
          moneyColumn("Spent", 90, "spentRupees"),
          moneyColumn("Left", 90, "remainingRupees"),
          countColumn("Used", 60, "utilizationPercentage", "%"),
        ],
      },
    ];
  }
  if (report.sectors) {
    return [
      {
        title: "Work areas",
        rows: report.sectors,
        columns: [
          textColumn("Work area", 215, (r) => r.name),
          countColumn("Vouchers", 60, "voucherCount"),
          moneyColumn("Paid", 90, "spentRupees"),
          countColumn("Share", 50, "percentage", "%"),
          moneyColumn("Approved, unpaid", 100, "committedRupees"),
        ],
      },
      {
        title: "Initiatives",
        rows: report.initiatives || [],
        columns: [
          textColumn("Initiative", 175, (r) => r.name),
          textColumn("Work area", 150, (r) => r.sector),
          moneyColumn("Paid", 90, "spentRupees"),
          moneyColumn("Approved, unpaid", 100, "committedRupees"),
        ],
      },
    ];
  }
  if (report.sources) {
    const columns = (first: ReportColumn) => [
      first,
      countColumn("Entries", 70, "count"),
      countColumn("Share", 70, "percentage", "%"),
      moneyColumn("Amount", 120, "amountRupees"),
    ];
    return [
      { title: "Income heads", rows: report.heads, columns: columns(textColumn("Income head", 255, (r) => r.name)) },
      { title: "How it was paid", rows: report.sources, columns: columns(textColumn("Payment source", 255, (r) => r.source)) },
      { title: "Months", rows: report.monthlyTrend, columns: [textColumn("Month", 395, (r) => r.month), moneyColumn("Amount", 120, "amountRupees")] },
    ];
  }
  return [
    {
      title: "Months",
      rows: report.monthlyBreakdown || [],
      columns: [
        textColumn("Month", 95, (r) => r.month),
        moneyColumn("Income", 105, "incomeRupees"),
        moneyColumn("Refunds", 105, "refundsRupees"),
        moneyColumn("Expenditure", 105, "expenseRupees"),
        moneyColumn("Net", 105, "netSurplusRupees"),
      ],
    },
  ];
}

function pdfTotals(report: any): [string, string][] {
  const totals: [string, string][] = [];
  if (report.totalEligibleAmountRupees !== undefined) totals.push(["80G donations with PAN", money(report.totalEligibleAmountRupees)]);
  if (report.missingPanCount) totals.push(["PAN missing, not added up", `${report.missingPanCount} donation${report.missingPanCount === 1 ? "" : "s"}`]);
  if (report.totalIncomeRupees !== undefined) totals.push(["Total income", money(report.totalIncomeRupees)]);
  if (report.totalExpenditureRupees !== undefined) totals.push(["Total expenditure", money(report.totalExpenditureRupees)]);
  if (report.refundsRupees !== undefined && report.netSurplusRupees === undefined) totals.push(["Refunds", money(report.refundsRupees)]);
  if (report.netIncomeRupees !== undefined) totals.push(["Income less refunds", money(report.netIncomeRupees)]);
  if (report.committedRupees !== undefined) totals.push(["Approved, not yet paid", money(report.committedRupees)]);
  if (report.netSurplusRupees !== undefined) totals.push(["Net after refunds", money(report.netSurplusRupees)]);
  if (report.totalAllocatedRupees !== undefined) totals.push(["Allocated", money(report.totalAllocatedRupees)]);
  if (report.totalSpentRupees !== undefined) totals.push(["Spent", money(report.totalSpentRupees)]);
  return totals.slice(0, 3);
}

/**
 * Report as PDF, every row included. It is printed from ISLAH's own records and says so: whether the
 * figures are audited is for the auditor to state, with their signature.
 */
export async function generateReportPDF(reportData: any): Promise<Buffer> {
  const org = await getOrgProfile();
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 40, size: "A4", bufferPages: true });
      const buffers: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", reject);

      const left = 40;
      const width = doc.page.width - 80;
      const bottom = doc.page.height - 55; // leaves room for the page number

      doc.rect(left, 40, width, 62).fill("#0b1b32");
      doc.font("Helvetica-Bold").fillColor("#ffffff").fontSize(17).text(org.name.toUpperCase(), left + 15, 53);
      doc.font("Helvetica").fillColor("#cbd5e1").fontSize(8.5)
        .text(`PAN: ${org.pan}   |   80G / ${org.approval80GSection}: ${org.approval80G}   |   12A / ${org.reg12ABSection}: ${org.reg12AB}`, left + 15, 79);

      doc.font("Helvetica-Bold").fillColor("#0f172a").fontSize(14).text(reportData.reportType, left, 118);
      doc.font("Helvetica").fillColor("#64748b").fontSize(9).text(
        [
          reportData.fy ? `Financial year ${reportData.fy}` : "",
          !reportData.fy && reportData.period?.from ? `${indianDate(reportData.period.from)} to ${indianDate(reportData.period.to || new Date())}` : "",
          reportData.filters?.certificate ? `Certificates ${reportData.filters.certificate}` : "",
          ...(reportData.filterText || []),
          `Printed on ${indianDate(new Date())}`,
        ].filter(Boolean).join("   |   "),
        left,
        137
      );

      let y = 158;
      const totals = pdfTotals(reportData);
      if (totals.length) {
        doc.rect(left, y, width, 42).fillAndStroke("#f8fafc", "#e2e8f0");
        totals.forEach(([label, value], i) => {
          const x = left + 15 + i * (width / 3);
          doc.font("Helvetica").fillColor("#64748b").fontSize(8.5).text(label, x, y + 9, { width: width / 3 - 20 });
          doc.font("Helvetica-Bold").fillColor("#0f172a").fontSize(12).text(value, x, y + 21, { width: width / 3 - 20 });
        });
        y += 56;
      }

      const tables = reportTables(reportData);
      for (const { title, rows, columns } of tables) {
        const drawRow = (cells: string[], header: boolean, shaded: boolean) => {
          const height = header ? 22 : 18;
          if (header || shaded) doc.rect(left, y, width, height).fill(header ? "#0f172a" : "#f1f5f9");
          doc.font(header ? "Helvetica-Bold" : "Helvetica").fillColor(header ? "#ffffff" : "#1e293b").fontSize(8.5);
          let x = left;
          cells.forEach((cell, i) => {
            const { width: w, right } = columns[i];
            doc.text(cell, x + 6, y + (header ? 7 : 5), { width: w - 12, height: 10, ellipsis: true, align: right ? "right" : "left" });
            x += w;
          });
          y += height;
        };
        const header = () => drawRow(columns.map((c) => c.title), true, false);

        // A table starts with its name, its heading and at least one row on the same page.
        if (y + 60 > bottom) {
          doc.addPage();
          y = 40;
        }
        if (tables.length > 1) {
          doc.font("Helvetica-Bold").fillColor("#0f172a").fontSize(10).text(title, left, y);
          y += 17;
        }
        header();
        rows.forEach((row, i) => {
          if (y + 18 > bottom) {
            doc.addPage();
            y = 40;
            header();
          }
          drawRow(columns.map((c) => String(c.value(row, i) ?? "")), false, i % 2 === 1);
        });
        if (!rows.length) {
          doc.font("Helvetica").fillColor("#64748b").fontSize(9).text("No entries in this period.", left + 6, y + 8);
          y += 26;
        }
        y += 14;
      }
      y -= 14;

      // Signature block, always below the last row
      if (y + 95 > bottom) {
        doc.addPage();
        y = 40;
      }
      y += 22;
      doc.rect(left, y, width, 66).lineWidth(0.8).stroke("#cbd5e1");
      doc.font("Helvetica").fillColor("#64748b").fontSize(8.5);
      doc.text("Prepared from ISLAH's own finance records. Not an audited statement.", left + 15, y + 12, { width: 260 });
      doc.moveTo(left + width - 195, y + 42).lineTo(left + width - 15, y + 42).stroke("#94a3b8");
      doc.text("Signature and seal", left + width - 195, y + 47, { width: 180, align: "center" });

      const pages = doc.bufferedPageRange();
      for (let i = 0; i < pages.count; i++) {
        doc.switchToPage(pages.start + i);
        doc.page.margins.bottom = 0; // otherwise writing down here starts a new page
        doc.font("Helvetica").fillColor("#94a3b8").fontSize(8)
          .text(`Page ${i + 1} of ${pages.count}`, left, doc.page.height - 38, { width, align: "right", lineBreak: false });
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
