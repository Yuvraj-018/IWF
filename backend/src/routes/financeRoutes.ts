import { Router } from "express";
import { getDashboardOverview } from "../controllers/financeDashboardController.js";
import {
  createExpense,
  correctExpense,
  listExpenses,
  reviewExpense,
  recordPayment,
  reverseExpense,
  getBudgets,
  setBudget,
} from "../controllers/expenseController.js";
import {
  listDonations,
  createManualDonation,
  listPendingManualDonations,
  listDonors,
  reviewManualDonation,
  downloadReceiptPdf,
  resendReceiptEmail,
  listReceipts,
} from "../controllers/donationController.js";
import {
  listBankAccounts,
  uploadBankStatement,
  listStatements,
  listStatementLines,
  triggerAutoMatch,
  confirmMatch,
  unmatch,
  getCandidates,
  recordDirectIncome,
  ignoreStatementLine,
  reviewLine,
} from "../controllers/reconciliationController.js";
import {
  createRefund,
  listRefunds,
  getRefundById,
} from "../controllers/refundController.js";
import {
  getIncomeBySource,
  getExpenditureBySector,
  getIncomeVsExpenditure,
  getBudgetVariance,
  getTax80GRegisterReport,
  exportFinancialReport,
} from "../controllers/reportController.js";
import { correct80GPan, set80GCertificate } from "../controllers/tax80gController.js";
import {
  publishSnapshot,
  listSnapshots,
  toggleSnapshotPublish,
  getPublicFinancialSummary,
} from "../controllers/transparencyController.js";
import { authenticate, optionalAuthenticate, requireAnyPermission, requirePermission, requireReauth } from "../middlewares/rbac.js";
import {
  checkPaymentAttempt,
  fetchSettlementsNow,
  listDisputes,
  countMissingMembershipFees,
  addMissingMembershipFees,
  listPaymentAttempts,
  listSettlements,
} from "../controllers/paymentController.js";
import { getTaxonomy, normalizeWorkArea } from "../config/financeTaxonomy.js";
import { Patient } from "../models/Patient.js";
import { ProgrammeInitiative } from "../models/ProgrammeInitiative.js";
import { getOrgProfile } from "../services/orgProfile.js";

export const financeRouter = Router();

/**
 * Overview Dashboard (Fixes Finding 4: Previously unauthenticated)
 */
financeRouter.get(
  "/dashboard/overview",
  authenticate,
  requirePermission("finance.dashboard:view"),
  getDashboardOverview
);

/**
 * Transactions & Donations Register
 */
financeRouter.get(
  "/donations",
  authenticate,
  requirePermission("finance.donation:view"),
  listDonations
);
financeRouter.post(
  "/donations/manual",
  authenticate,
  requirePermission("finance.donation:create"),
  createManualDonation
);
financeRouter.get(
  "/donations/pending-approval",
  authenticate,
  requirePermission("finance.donation:view"),
  listPendingManualDonations
);
// Donor directory: one row per donor, contact details masked without finance access.
financeRouter.get("/donors", authenticate, requirePermission("community.directory:view"), listDonors);
financeRouter.post(
  "/donations/:id/review",
  authenticate,
  requirePermission("finance.donation:approve"),
  reviewManualDonation
);

/** Classification lists, the initiatives to choose from, and the bank account saved in the CMS. */
financeRouter.get("/taxonomy", authenticate, async (_req, res) => {
  const [initiatives, patients, org] = await Promise.all([

    ProgrammeInitiative.find({ status: { $ne: "Archived" } }).select("title code sectorCode").sort({ title: 1 }).limit(500).lean().catch(() => []),
    Patient.find({ status: { $ne: "Closed" }, "closing.status": { $ne: "requested" }, archivedAt: { $exists: false } }).select("slug name verificationId").sort({ name: 1 }).limit(500).lean().catch(() => []),
    getOrgProfile(),
  ]);
  res.json({
    success: true,
    data: {
      ...getTaxonomy(),
      initiatives: initiatives.map((i) => ({
        id: String(i._id),
        name: i.code ? `${i.title} (${i.code})` : i.title,
        workArea: normalizeWorkArea(i.sectorCode),
      })),
      // Open patient cases, to say which patient a donation or bill belongs to.
      patients: patients.map((p) => ({ slug: p.slug, name: `${p.name} (${p.verificationId})` })),
      bankAccount: [org.bankName, org.bankAccountNo && `A/c ending ${org.bankAccountNo.slice(-4)}`].filter(Boolean).join(", "),
    },
  });
});

/**
 * Receipts & Acknowledgements
 */
financeRouter.get(
  "/receipts",
  authenticate,
  requirePermission("finance.receipt:view"),
  listReceipts
);
// Staff, or the donor signed in to My Account
financeRouter.get("/receipts/:receiptNo/pdf", optionalAuthenticate, downloadReceiptPdf);
financeRouter.post(
  "/receipts/:receiptNo/resend",
  authenticate,
  requirePermission("finance.receipt:edit"),
  resendReceiptEmail
);

/**
 * Expense Management & Approval Workflow
 */
financeRouter.get(
  "/expenses",
  authenticate,
  requirePermission("finance.expense:view"),
  listExpenses
);
financeRouter.post(
  "/expenses",
  authenticate,
  requirePermission("finance.expense:create"),
  createExpense
);
financeRouter.patch("/expenses/:id", authenticate, requirePermission("finance.expense:create"), correctExpense);
financeRouter.post(
  "/expenses/:id/review",
  authenticate,
  requirePermission("finance.expense:approve"),
  reviewExpense
);
financeRouter.post(
  "/expenses/:id/pay",
  authenticate,
  requirePermission("finance.expense:pay"),
  recordPayment
);
financeRouter.post(
  "/expenses/:id/reverse",
  authenticate,
  requirePermission("finance.expense:reverse"),
  requireReauth(15),
  reverseExpense
);

/**
 * Budget Management
 */
financeRouter.get(
  "/budgets",
  authenticate,
  requireAnyPermission("finance.budget:view", "programme.budget:view"),
  getBudgets
);
financeRouter.post(
  "/budgets",
  authenticate,
  requirePermission("finance.budget:edit"),
  setBudget
);

/**
 * Online payments: tries (also failed ones), transfers to the bank, disputes
 */
financeRouter.get("/online/attempts", authenticate, requirePermission("finance.donation:view"), listPaymentAttempts);
financeRouter.post("/online/attempts/:orderId/check", authenticate, requirePermission("finance.donation:create"), checkPaymentAttempt);
financeRouter.get("/online/settlements", authenticate, requirePermission("finance.reconciliation:view"), listSettlements);
financeRouter.post("/online/settlements/fetch", authenticate, requirePermission("finance.reconciliation:create"), fetchSettlementsNow);
financeRouter.get("/online/membership-fees", authenticate, requirePermission("finance.donation:view"), countMissingMembershipFees);
financeRouter.post("/online/membership-fees", authenticate, requirePermission("finance.donation:create"), addMissingMembershipFees);
financeRouter.get("/online/disputes", authenticate, requirePermission("finance.refund:view"), listDisputes);

/**
 * Bank Reconciliation Engine
 */
financeRouter.get(
  "/reconciliation/accounts",
  authenticate,
  requirePermission("finance.reconciliation:view"),
  listBankAccounts
);
financeRouter.get(
  "/reconciliation/statements",
  authenticate,
  requirePermission("finance.reconciliation:view"),
  listStatements
);
financeRouter.post(
  "/reconciliation/upload",
  authenticate,
  requirePermission("finance.reconciliation:create"),
  uploadBankStatement
);
financeRouter.get(
  "/reconciliation/lines",
  authenticate,
  requirePermission("finance.reconciliation:view"),
  listStatementLines
);
financeRouter.post(
  "/reconciliation/auto-match",
  authenticate,
  requirePermission("finance.reconciliation:reconcile"),
  triggerAutoMatch
);
financeRouter.post(
  "/reconciliation/match",
  authenticate,
  requirePermission("finance.reconciliation:reconcile"),
  confirmMatch
);
financeRouter.post(
  "/reconciliation/unmatch",
  authenticate,
  requirePermission("finance.reconciliation:unmatch"),
  unmatch
);
financeRouter.get(
  "/reconciliation/lines/:lineId/candidates",
  authenticate,
  requirePermission("finance.reconciliation:view"),
  getCandidates
);
financeRouter.post(
  "/reconciliation/direct-income",
  authenticate,
  requirePermission("finance.reconciliation:reconcile"),
  recordDirectIncome
);
financeRouter.post(
  "/reconciliation/review",
  authenticate,
  requirePermission("finance.reconciliation:reconcile"),
  reviewLine
);
financeRouter.post(
  "/reconciliation/ignore",
  authenticate,
  requirePermission("finance.reconciliation:ignore"),
  ignoreStatementLine
);

/**
 * Refunds & Reversals Workflow
 */
financeRouter.get(
  "/refunds",
  authenticate,
  requirePermission("finance.refund:view"),
  listRefunds
);
financeRouter.post(
  "/refunds",
  authenticate,
  requirePermission("finance.refund:create"),
  createRefund
);
financeRouter.get(
  "/refunds/:id",
  authenticate,
  requirePermission("finance.refund:view"),
  getRefundById
);

/**
 * Statutory Financial Reports Suite
 */
financeRouter.get(
  "/reports/income-source",
  authenticate,
  requirePermission("finance.report:view"),
  getIncomeBySource
);
financeRouter.get(
  "/reports/expenditure-sector",
  authenticate,
  requirePermission("finance.report:view"),
  getExpenditureBySector
);
financeRouter.get(
  "/reports/income-vs-expenditure",
  authenticate,
  requirePermission("finance.report:view"),
  getIncomeVsExpenditure
);
financeRouter.get(
  "/reports/budget-variance",
  authenticate,
  requirePermission("finance.report:view"),
  getBudgetVariance
);
financeRouter.get(
  "/reports/80g-register",
  authenticate,
  requireAnyPermission("finance.report:view", "finance.donation:view"),
  getTax80GRegisterReport
);
financeRouter.post("/80g/certificates", authenticate, requirePermission("finance.receipt:edit"), set80GCertificate);
financeRouter.patch("/80g/:id/pan", authenticate, requirePermission("finance.receipt:edit"), correct80GPan);
financeRouter.get(
  "/reports/export",
  authenticate,
  requirePermission("finance.report:export"),
  exportFinancialReport
);

/**
 * Public Transparency Snapshot Publisher
 */
financeRouter.post(
  "/transparency/publish",
  authenticate,
  requirePermission("finance.transparency:publish"),
  requireReauth(15),
  publishSnapshot
);
financeRouter.get(
  "/transparency/snapshots",
  authenticate,
  requirePermission("finance.transparency:view"),
  listSnapshots
);
financeRouter.post(
  "/transparency/snapshots/:id/toggle",
  authenticate,
  requirePermission("finance.transparency:toggle"),
  toggleSnapshotPublish
);

/**
 * Unauthenticated Public Financial Transparency Summary
 */
financeRouter.get("/public/transparency/financial-summary", getPublicFinancialSummary);
