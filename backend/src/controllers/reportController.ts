import { Request, Response } from "express";
import {
  generateIncomeBySourceReport,
  generateExpenditureBySectorReport,
  generateIncomeVsExpenditureReport,
  generateBudgetVarianceReport,
  generateTax80GRegister,
  generateReportCSV,
  generateReportPDF,
  type Register80GParams,
  type ReportFilterParams,
} from "../services/reportService.js";
import { holds, type RbacRequest } from "../middlewares/rbac.js";
import { istDayRange } from "../utils/dateUtils.js";

/** Period, certificate status, PAN and search, as chosen on the 80G register. */
function register80GParams(req: RbacRequest): Register80GParams {
  const { fy, from, to, certificate, pan, search, notAsked } = req.query;
  const days = istDayRange(from, to);
  return {
    fy: fy ? String(fy) : undefined,
    ...days,
    certificate: certificate === "issued" || certificate === "pending" ? certificate : undefined,
    pan: pan === "missing" || pan === "valid" ? pan : undefined,
    search: typeof search === "string" ? search : undefined,
    notAsked: notAsked === "true",
    maskPan: !holds(req.adminUser, "finance.report:view") && !holds(req.adminUser, "finance.donation:view_pii"),
  };
}

const chosen = (value: unknown) => (typeof value === "string" && value && value !== "all" ? value : undefined);

/** Period, work area, initiative and office, the same for the screen and the downloads. A date range wins over the year. */
function reportFilters(req: Request): ReportFilterParams {
  const { fy, from, to, workAreaId, initiativeId, office } = req.query;
  const days = istDayRange(from, to);
  return {
    fy: days.from || days.to ? undefined : chosen(fy),
    ...days,
    workAreaId: chosen(workAreaId),
    initiativeId: chosen(initiativeId),
    office: chosen(office),
  };
}

const reportRoute = (name: string, generate: (filters: ReportFilterParams) => Promise<unknown>) =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      res.json({ success: true, data: await generate(reportFilters(req)) });
    } catch (error: any) {
      console.error(`${name} report error:`, error);
      res.status(500).json({ success: false, message: "Failed to generate report", error: error.message });
    }
  };

export const getIncomeBySource = reportRoute("Income", generateIncomeBySourceReport);
export const getExpenditureBySector = reportRoute("Expenditure", generateExpenditureBySectorReport);
export const getIncomeVsExpenditure = reportRoute("Income and expenditure", generateIncomeVsExpenditureReport);
export const getBudgetVariance = reportRoute("Budget", ({ fy }) => generateBudgetVarianceReport(fy));

/**
 * 5. Statutory 80G Tax Exemption Register
 */
export async function getTax80GRegisterReport(req: Request, res: Response): Promise<void> {
  try {
    const report = await generateTax80GRegister(register80GParams(req));
    res.json({ success: true, data: report });
  } catch (error: any) {
    console.error("getTax80GRegisterReport error:", error);
    res.status(500).json({ success: false, message: "Failed to generate 80G register", error: error.message });
  }
}

/**
 * 6. Export Financial Report (CSV or PDF)
 */
export async function exportFinancialReport(req: Request, res: Response): Promise<void> {
  try {
    const { reportType, format = "csv" } = req.query;
    const filter = reportFilters(req);
    let reportData: any = null;

    switch (reportType) {
      case "income-source":
        reportData = await generateIncomeBySourceReport(filter);
        break;
      case "expenditure-sector":
        reportData = await generateExpenditureBySectorReport(filter);
        break;
      case "income-vs-expenditure":
        reportData = await generateIncomeVsExpenditureReport(filter);
        break;
      case "budget-variance":
        reportData = await generateBudgetVarianceReport(filter.fy);
        break;
      case "80g-register":
      default:
        reportData = await generateTax80GRegister(register80GParams(req));
        break;
    }

    if (format === "pdf") {
      const pdfBuffer = await generateReportPDF(reportData);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${reportType || "financial-report"}-${Date.now()}.pdf"`
      );
      res.send(pdfBuffer);
      return;
    }

    // Default to CSV
    const csvContent = generateReportCSV(reportData);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${reportType || "financial-report"}-${Date.now()}.csv"`
    );
    res.send("\uFEFF" + csvContent); // the mark makes Excel read Hindi names correctly
  } catch (error: any) {
    console.error("exportFinancialReport error:", error);
    res.status(500).json({ success: false, message: "Failed to export report", error: error.message });
  }
}

