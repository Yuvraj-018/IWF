import { Types } from "mongoose";
import PDFDocument from "pdfkit";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";
import { Budget } from "../models/Budget.js";
import { WorkArea } from "../models/WorkArea.js";
import { Refund } from "../models/Refund.js";
import { isValidPan } from "../utils/pan.js";
import { getOrgProfile } from "./orgProfile.js";
import { csvCell } from "../utils/csv.js";
import { istDay } from "../utils/dateUtils.js";

export interface ReportFilterParams {
  fy?: string;
  from?: Date;
  to?: Date;
  workAreaId?: string;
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

export const WORK_AREA_NAMES: Record<string, string> = {
  EDU: "Education & Learning",
  HLT: "Healthcare & Well-being",
  WYE: "Women & Youth Empowerment",
  SLE: "Skills, Livelihoods & Entrepreneurship",
  SJL: "Social Justice & Legal Empowerment",
  AGR: "Agriculture & Rural Livelihoods",
  ENV: "Environment & Sustainable Development",
  HRR: "Humanitarian Relief & Rehabilitation",
};

/**
 * 1. Income by Source & Period Report
 */
export async function generateIncomeBySourceReport(params: ReportFilterParams) {
  const query: any = { direction: "credit" };
  if (params.fy) query.fy = params.fy;
  if (params.from || params.to) {
    query.effectiveDate = {};
    if (params.from) query.effectiveDate.$gte = params.from;
    if (params.to) query.effectiveDate.$lte = params.to;
  }

  const entries = await LedgerEntry.find(query);

  let totalGrossPaise = 0;
  let totalNetPaise = 0;

  const sourceMap: Record<string, { count: number; grossPaise: number; netPaise: number }> = {
    Online: { count: 0, grossPaise: 0, netPaise: 0 },
    "Bank Transfer": { count: 0, grossPaise: 0, netPaise: 0 },
    Cash: { count: 0, grossPaise: 0, netPaise: 0 },
    Cheque: { count: 0, grossPaise: 0, netPaise: 0 },
    Other: { count: 0, grossPaise: 0, netPaise: 0 },
  };

  const monthlyTrend: Record<string, number> = {};

  for (const entry of entries) {
    totalGrossPaise += entry.amountPaise;
    totalNetPaise += entry.amountPaise;

    let src = "Other";
    const method = (entry.paymentMethod || "").toLowerCase();
    if (method.includes("online") || method.includes("upi") || method.includes("razorpay")) {
      src = "Online";
    } else if (method.includes("bank") || method.includes("transfer") || method.includes("neft") || method.includes("rtgs")) {
      src = "Bank Transfer";
    } else if (method.includes("cash")) {
      src = "Cash";
    } else if (method.includes("cheque")) {
      src = "Cheque";
    }

    if (!sourceMap[src]) {
      sourceMap[src] = { count: 0, grossPaise: 0, netPaise: 0 };
    }
    sourceMap[src].count++;
    sourceMap[src].grossPaise += entry.amountPaise;
    sourceMap[src].netPaise += entry.amountPaise;

    const m = entry.month || "Unknown";
    monthlyTrend[m] = (monthlyTrend[m] || 0) + entry.amountPaise;
  }

  const sources = Object.entries(sourceMap).map(([source, data]) => ({
    source,
    count: data.count,
    amountRupees: data.grossPaise / 100,
    percentage: totalGrossPaise > 0 ? Math.round((data.grossPaise / totalGrossPaise) * 100) : 0,
  }));

  return {
    reportType: "Income by Source & Period",
    period: { fy: params.fy || "All Years", from: params.from, to: params.to },
    totalIncomeRupees: totalGrossPaise / 100,
    totalTransactionsCount: entries.length,
    sources,
    monthlyTrend: Object.entries(monthlyTrend)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, paise]) => ({ month, amountRupees: paise / 100 })),
  };
}

/**
 * 2. Expenditure by Work Area & Initiative Report
 */
export async function generateExpenditureBySectorReport(params: ReportFilterParams) {
  const query: any = { status: { $in: ["approved", "paid"] } };
  if (params.workAreaId && params.workAreaId !== "all") query.workAreaId = params.workAreaId;
  if (params.from || params.to) {
    query.date = {};
    if (params.from) query.date.$gte = params.from;
    if (params.to) query.date.$lte = params.to;
  }

  const expenses = await Expense.find(query);

  let totalSpentPaise = 0;
  const sectorMap: Record<string, { count: number; spentPaise: number; heads: Record<string, number> }> = {};

  for (const exp of expenses) {
    totalSpentPaise += exp.amountPaise;
    const sec = exp.workAreaId || "GEN";

    if (!sectorMap[sec]) {
      sectorMap[sec] = { count: 0, spentPaise: 0, heads: {} };
    }
    sectorMap[sec].count++;
    sectorMap[sec].spentPaise += exp.amountPaise;

    const head = exp.head || "General Expense";
    sectorMap[sec].heads[head] = (sectorMap[sec].heads[head] || 0) + exp.amountPaise;
  }

  const sectors = Object.entries(sectorMap).map(([code, data]) => ({
    code,
    name: WORK_AREA_NAMES[code] || `Work Area ${code}`,
    voucherCount: data.count,
    spentRupees: data.spentPaise / 100,
    percentage: totalSpentPaise > 0 ? Math.round((data.spentPaise / totalSpentPaise) * 100) : 0,
    heads: Object.entries(data.heads).map(([head, paise]) => ({
      head,
      amountRupees: paise / 100,
    })),
  }));

  return {
    reportType: "Expenditure by Work Area & Initiative",
    totalExpenditureRupees: totalSpentPaise / 100,
    totalVouchersCount: expenses.length,
    sectors: sectors.sort((a, b) => b.spentRupees - a.spentRupees),
  };
}

/**
 * 3. Income vs Expenditure Statement
 */
export async function generateIncomeVsExpenditureReport(params: ReportFilterParams) {
  const query: any = {};
  if (params.fy) query.fy = params.fy;
  if (params.from || params.to) {
    query.effectiveDate = {};
    if (params.from) query.effectiveDate.$gte = params.from;
    if (params.to) query.effectiveDate.$lte = params.to;
  }

  const entries = await LedgerEntry.find(query);

  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  const monthlyStats: Record<string, { incomePaise: number; expensePaise: number }> = {};

  for (const entry of entries) {
    const m = entry.month || "Unknown";
    if (!monthlyStats[m]) {
      monthlyStats[m] = { incomePaise: 0, expensePaise: 0 };
    }

    if (entry.direction === "credit") {
      totalIncomePaise += entry.amountPaise;
      monthlyStats[m].incomePaise += entry.amountPaise;
    } else {
      totalExpensePaise += entry.amountPaise;
      monthlyStats[m].expensePaise += entry.amountPaise;
    }
  }

  const netSurplusPaise = totalIncomePaise - totalExpensePaise;
  const surplusMarginPercentage = totalIncomePaise > 0 ? Math.round((netSurplusPaise / totalIncomePaise) * 100) : 0;

  const months = Object.entries(monthlyStats)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => {
      const surplus = data.incomePaise - data.expensePaise;
      return {
        month,
        incomeRupees: data.incomePaise / 100,
        expenseRupees: data.expensePaise / 100,
        netSurplusRupees: surplus / 100,
      };
    });

  return {
    reportType: "Income vs Expenditure Statement",
    fy: params.fy || "All Years",
    totalIncomeRupees: totalIncomePaise / 100,
    totalExpenditureRupees: totalExpensePaise / 100,
    netSurplusRupees: netSurplusPaise / 100,
    surplusMarginPercentage,
    monthlyBreakdown: months,
  };
}

/**
 * 4. Budget vs Actual Variance Report
 */
export async function generateBudgetVarianceReport(fy: string = "2025-26") {
  const budgets = await Budget.find({ fy });
  const sectorBudgets: Record<string, number> = {};
  for (const b of budgets) {
    sectorBudgets[b.workAreaId] = (sectorBudgets[b.workAreaId] || 0) + b.allocatedPaise;
  }

  // Get actual spends from LedgerEntry
  const expenseEntries = await LedgerEntry.find({
    fy,
    direction: "debit",
    type: "expense",
  });

  const sectorSpends: Record<string, number> = {};
  for (const e of expenseEntries) {
    const code = e.workAreaId || "GEN";
    sectorSpends[code] = (sectorSpends[code] || 0) + e.amountPaise;
  }

  const allCodes = Array.from(new Set([...Object.keys(sectorBudgets), ...Object.keys(WORK_AREA_NAMES)]));

  let totalAllocatedPaise = 0;
  let totalSpentPaise = 0;

  const rows = allCodes.map((code) => {
    const allocatedPaise = sectorBudgets[code] || 0;
    const spentPaise = sectorSpends[code] || 0;
    const remainingPaise = allocatedPaise - spentPaise;
    const utilizationPercentage = allocatedPaise > 0 ? Math.round((spentPaise / allocatedPaise) * 100) : 0;

    totalAllocatedPaise += allocatedPaise;
    totalSpentPaise += spentPaise;

    return {
      workAreaId: code,
      name: WORK_AREA_NAMES[code] || code,
      allocatedRupees: allocatedPaise / 100,
      spentRupees: spentPaise / 100,
      remainingRupees: remainingPaise / 100,
      utilizationPercentage,
      status: utilizationPercentage > 100 ? "over_budget" : utilizationPercentage >= 85 ? "near_limit" : "within_budget",
    };
  });

  return {
    reportType: "Budget vs Actual Variance Report",
    fy,
    totalAllocatedRupees: totalAllocatedPaise / 100,
    totalSpentRupees: totalSpentPaise / 100,
    remainingBalanceRupees: (totalAllocatedPaise - totalSpentPaise) / 100,
    overallUtilizationPercentage:
      totalAllocatedPaise > 0 ? Math.round((totalSpentPaise / totalAllocatedPaise) * 100) : 0,
    sectors: rows.sort((a, b) => b.allocatedRupees - a.allocatedRupees),
  };
}

/** First and last moment (India time) of a financial year such as "2026-27". */
function financialYearRange(fy: string): { from: Date; to: Date } | null {
  const start = /^(\d{4})-\d{2}$/.exec(fy)?.[1];
  if (!start) return null;
  return { from: new Date(`${start}-04-01T00:00:00+05:30`), to: new Date(`${Number(start) + 1}-03-31T23:59:59.999+05:30`) };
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
    // 80G Register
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
  } else if (reportData.sectors && reportData.reportType.includes("Budget")) {
    // Budget Variance
    const header = "Work Area ID,Sector Name,Allocated (INR),Spent (INR),Remaining (INR),Utilization %,Status\n";
    const rows = reportData.sectors
      .map((s: any) =>
        [s.workAreaId, `"${s.name}"`, s.allocatedRupees, s.spentRupees, s.remainingRupees, `${s.utilizationPercentage}%`, s.status].join(",")
      )
      .join("\n");
    return header + rows;
  } else if (reportData.monthlyBreakdown) {
    // Income vs Expenditure
    const header = "Month,Income (INR),Expenditure (INR),Net Surplus (INR)\n";
    const rows = reportData.monthlyBreakdown
      .map((m: any) => [m.month, m.incomeRupees, m.expenseRupees, m.netSurplusRupees].join(","))
      .join("\n");
    return header + rows;
  } else if (reportData.sources) {
    // Income by Source
    const header = "Payment Source,Transactions Count,Amount (INR),Share %\n";
    const rows = reportData.sources
      .map((s: any) => [`"${s.source}"`, s.count, s.amountRupees, `${s.percentage}%`].join(","))
      .join("\n");
    return header + rows;
  } else if (reportData.sectors) {
    // Expenditure by Sector
    const header = "Work Area ID,Sector Name,Voucher Count,Spent (INR),Share %\n";
    const rows = reportData.sectors
      .map((s: any) => [s.code, `"${s.name}"`, s.voucherCount, s.spentRupees, `${s.percentage}%`].join(","))
      .join("\n");
    return header + rows;
  }

  return "Metric,Value\nReport," + reportData.reportType;
}

// The PDF's built-in font has no rupee sign.
const money = (n: unknown) => `Rs. ${Number(n || 0).toLocaleString("en-IN")}`;
const indianDate = (d: unknown) => new Date(d as string).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });

interface PdfColumn {
  title: string;
  width: number;
  right?: boolean;
  value: (row: any, index: number) => string;
}

/** Rows and columns of the report's table. Widths add up to 515 (A4 without its margins). */
function pdfTable(report: any): { rows: any[]; columns: PdfColumn[] } {
  if (report.records) {
    return {
      rows: report.records,
      columns: [
        { title: "No.", width: 30, value: (_r, i) => String(i + 1) },
        { title: "Receipt No.", width: 92, value: (r) => r.receiptNo },
        { title: "Date", width: 58, value: (r) => indianDate(r.date) },
        { title: "Donor", width: 120, value: (r) => r.donorName },
        { title: "PAN", width: 75, value: (r) => r.pan },
        { title: "Amount", width: 75, right: true, value: (r) => money(r.amountRupees) },
        { title: "Certificate", width: 65, value: (r) => r.certificateStatus },
      ],
    };
  }
  if (report.sectors && report.totalAllocatedRupees !== undefined) {
    return {
      rows: report.sectors,
      columns: [
        { title: "Sector", width: 215, value: (r) => r.name },
        { title: "Allocated", width: 100, right: true, value: (r) => money(r.allocatedRupees) },
        { title: "Spent", width: 100, right: true, value: (r) => money(r.spentRupees) },
        { title: "Remaining", width: 100, right: true, value: (r) => money(r.remainingRupees) },
      ],
    };
  }
  if (report.sectors) {
    return {
      rows: report.sectors,
      columns: [
        { title: "Sector", width: 255, value: (r) => r.name },
        { title: "Vouchers", width: 70, right: true, value: (r) => String(r.voucherCount ?? 0) },
        { title: "Share", width: 70, right: true, value: (r) => `${r.percentage || 0}%` },
        { title: "Spent", width: 120, right: true, value: (r) => money(r.spentRupees) },
      ],
    };
  }
  if (report.sources) {
    return {
      rows: report.sources,
      columns: [
        { title: "Source", width: 255, value: (r) => r.source },
        { title: "Entries", width: 70, right: true, value: (r) => String(r.count ?? 0) },
        { title: "Share", width: 70, right: true, value: (r) => `${r.percentage || 0}%` },
        { title: "Amount", width: 120, right: true, value: (r) => money(r.amountRupees) },
      ],
    };
  }
  return {
    rows: report.monthlyBreakdown || [],
    columns: [
      { title: "Month", width: 155, value: (r) => r.month },
      { title: "Income", width: 120, right: true, value: (r) => money(r.incomeRupees) },
      { title: "Expenditure", width: 120, right: true, value: (r) => money(r.expenseRupees) },
      { title: "Surplus", width: 120, right: true, value: (r) => money(r.netSurplusRupees) },
    ],
  };
}

function pdfTotals(report: any): [string, string][] {
  const totals: [string, string][] = [];
  if (report.totalEligibleAmountRupees !== undefined) totals.push(["80G donations with PAN", money(report.totalEligibleAmountRupees)]);
  if (report.missingPanCount) totals.push(["PAN missing, not added up", `${report.missingPanCount} donation${report.missingPanCount === 1 ? "" : "s"}`]);
  if (report.totalIncomeRupees !== undefined) totals.push(["Total income", money(report.totalIncomeRupees)]);
  if (report.totalExpenditureRupees !== undefined) totals.push(["Total expenditure", money(report.totalExpenditureRupees)]);
  if (report.netSurplusRupees !== undefined) totals.push(["Net surplus", money(report.netSurplusRupees)]);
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
        .text(`PAN: ${org.pan}   |   80G: ${org.approval80G}   |   12A: ${org.reg12AB}`, left + 15, 79);

      doc.font("Helvetica-Bold").fillColor("#0f172a").fontSize(14).text(reportData.reportType, left, 118);
      doc.font("Helvetica").fillColor("#64748b").fontSize(9).text(
        [
          reportData.fy ? `Financial year ${reportData.fy}` : "",
          !reportData.fy && reportData.period?.from ? `${indianDate(reportData.period.from)} to ${indianDate(reportData.period.to || new Date())}` : "",
          reportData.filters?.certificate ? `Certificates ${reportData.filters.certificate}` : "",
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

      const { rows, columns } = pdfTable(reportData);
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
