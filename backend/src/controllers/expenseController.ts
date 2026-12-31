import { openPatientError } from "../services/patientRecords.js";
import { Request, Response } from "express";
import { Expense } from "../models/Expense.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Budget } from "../models/Budget.js";
import {
  getNextExpenseNo,
  getNextTransactionNo,
  getCurrentFinancialYear,
} from "../utils/idGenerator.js";
import { evidenceLinks } from "../utils/evidenceLinks.js";
import { getActor, logAudit } from "../services/auditService.js";
import { checkSeparationOfDuties } from "../services/separationOfDuties.js";
import { applyScopeFilter } from "../utils/piiFilter.js";
import { RbacRequest } from "../middlewares/rbac.js";
import { financialYearOf, monthKeyOf } from "../utils/idGenerator.js";
import { GENERAL_FUND, WORK_AREAS, isFundingSource, isOffice, normalizeWorkArea } from "../config/financeTaxonomy.js";
import { financialYearRange, payableAt, yearSpend } from "../services/reportService.js";
import { istDay } from "../utils/dateUtils.js";
import { escapeRegex } from "../utils/escapeRegex.js";

/**
 * Single status the spec's expense register shows:
 * submitted → approved → paid → reconciled (or returned / rejected / cancelled).
 */
function expenseLifecycle(e: { status: string; payment?: { status?: string }; reconciledAt?: Date }): string {
  if (e.status !== "approved") return e.status;
  if (e.payment?.status !== "paid") return "approved";
  return e.reconciledAt ? "reconciled" : "paid";
}

/** The typed part of a voucher, or what is wrong with it. */
function readVoucher(body: Record<string, any>): { error: string } | { error?: undefined; fields: Record<string, unknown> } {
  const { date, amount, head, payeeName, description, office, fundingSource } = body;
  // What is spent on a patient is healthcare.
  const patientSlug = body.patientSlug ? String(body.patientSlug) : undefined;
  const workAreaId = patientSlug ? "HLT" : body.workAreaId;
  if (!amount || !head || !workAreaId || !payeeName || !description) return { error: "Missing required expense voucher fields" };
  if (!(Number(amount) > 0)) return { error: "Amount must be greater than zero" };
  if (office && !isOffice(office)) return { error: "Unknown office" };
  if (fundingSource && !isFundingSource(fundingSource)) return { error: "Unknown funding source" };
  return {
    fields: {
      date: date ? new Date(date) : new Date(),
      amountPaise: Math.round(Number(amount) * 100),
      head,
      workAreaId: normalizeWorkArea(workAreaId),
      initiativeId: body.initiativeId || undefined,
      patientSlug,
      office: office || undefined,
      fundingSource: fundingSource || "general",
      payee: { name: payeeName, pan: body.payeePan, gstin: body.payeeGstin, bankDetails: body.payeeBankDetails },
      invoiceRef: body.invoiceRef,
      description,
      evidenceUrls: evidenceLinks(body.evidenceUrls),
    },
  };
}

/** A new voucher always waits for somebody else's approval, a super admin's too. */
export async function createExpense(req: Request, res: Response): Promise<void> {
  try {
    const voucher = readVoucher(req.body);
    if (voucher.error !== undefined) {
      res.status(400).json({ success: false, message: voucher.error });
      return;
    }
    const caseError = voucher.fields.patientSlug ? await openPatientError(String(voucher.fields.patientSlug)) : null;
    if (caseError) {
      res.status(400).json({ success: false, message: caseError });
      return;
    }
    const expenseNo = await getNextExpenseNo((voucher.fields.date as Date).getFullYear());
    const actor = getActor(req);
    const createdBy = actor.name || actor.email || "finance_staff";
    const expense = await Expense.create({
      ...voucher.fields,
      expenseNo,
      status: "submitted",
      payment: { status: "unpaid", method: req.body.paymentMethod || "Bank Transfer" },
      approval: { status: "pending" },
      createdBy,
    });

    await logAudit({
      req,
      action: "finance.expense:create",
      resourceType: "expense",
      resourceId: expense._id.toString(),
      after: { expenseNo, amount: Number(req.body.amount), head: req.body.head, workAreaId: req.body.workAreaId },
      reason: `Expense voucher ${expenseNo} created by ${createdBy}`,
    });

    res.status(201).json({ success: true, message: `Expense voucher ${expenseNo} submitted successfully`, data: expense });
  } catch (error: any) {
    console.error("createExpense error:", error);
    res.status(500).json({ success: false, message: "Failed to create expense voucher", error: error.message });
  }
}

/** PATCH /api/finance/expenses/:id: the person who made a returned voucher corrects it and sends it again. */
export async function correctExpense(req: Request, res: Response): Promise<void> {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      res.status(404).json({ success: false, message: "Expense voucher not found" });
      return;
    }
    if (expense.status !== "returned") {
      res.status(409).json({ success: false, message: "Only a voucher that was returned for correction can be changed." });
      return;
    }
    const actor = getActor(req);
    if (![actor.name, actor.email].includes(expense.createdBy)) {
      res.status(403).json({ success: false, message: `Only ${expense.createdBy}, who made this voucher, can correct it.` });
      return;
    }
    const voucher = readVoucher(req.body);
    if (voucher.error !== undefined) {
      res.status(400).json({ success: false, message: voucher.error });
      return;
    }
    const caseError = voucher.fields.patientSlug ? await openPatientError(String(voucher.fields.patientSlug)) : null;
    if (caseError) {
      res.status(400).json({ success: false, message: caseError });
      return;
    }
    const before = { amount: expense.amountPaise / 100, head: expense.head, workAreaId: expense.workAreaId, payee: expense.payee?.name };
    // The form does not show the saved PAN and bank details, so an empty box keeps them.
    const payee = voucher.fields.payee as Record<string, string | undefined>;
    for (const k of ["pan", "gstin", "bankDetails"] as const) payee[k] ||= expense.payee?.[k];
    expense.set({ ...voucher.fields, status: "submitted", approval: { status: "pending" } });
    await expense.save();
    await logAudit({
      req,
      action: "finance.expense:correct",
      resourceType: "expense",
      resourceId: expense._id.toString(),
      before,
      after: { amount: expense.amountPaise / 100, head: expense.head, workAreaId: expense.workAreaId, payee: expense.payee?.name },
      reason: `Expense voucher ${expense.expenseNo} corrected after return`,
    });
    res.json({ success: true, message: `Expense voucher ${expense.expenseNo} is sent for review again`, data: expense });
  } catch (error: any) {
    console.error("correctExpense error:", error);
    res.status(500).json({ success: false, message: "The voucher could not be corrected" });
  }
}

/**
 * 2. List Expenses with advanced filtering & tab stages
 */
export async function listExpenses(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    let filter: any = {};

    // Tab stage filter
    const stage = req.query.stage as string;
    if (stage === "pending") {
      filter.status = "submitted";
    } else if (stage === "approved") {
      filter.status = "approved";
      filter["payment.status"] = "unpaid";
    } else if (stage === "paid") {
      filter.status = "approved";
      filter["payment.status"] = "paid";
      filter.reconciledAt = { $exists: false };
    } else if (stage === "reconciled") {
      filter.status = "approved";
      filter["payment.status"] = "paid";
      filter.reconciledAt = { $exists: true };
    } else if (req.query.status && req.query.status !== "all") {
      filter.status = req.query.status;
    }

    if (req.query.head && req.query.head !== "all") {
      filter.head = req.query.head;
    }

    if (req.query.workAreaId && req.query.workAreaId !== "all") {
      filter.workAreaId = String(req.query.workAreaId).toUpperCase();
    }

    if (req.query.office && req.query.office !== "all") {
      filter.office = String(req.query.office);
    }

    if (req.query.fundingSource && req.query.fundingSource !== "all") {
      filter.fundingSource = String(req.query.fundingSource);
    }

    // A paid voucher belongs to the year it was paid in, like in the budgets and reports. One that still has to
    // be reviewed or paid stays in view after 31 March too, until it is settled.
    const year = financialYearRange(String(req.query.fy || ""));
    if (year) {
      const within = { $gte: year.from, $lte: year.to };
      filter.$and = [
        {
          $or: [
            { status: "approved", "payment.status": "paid", "payment.date": within },
            { status: "approved", "payment.status": { $ne: "paid" }, date: { $lte: year.to } },
            { status: { $in: ["submitted", "returned"] }, date: { $lte: year.to } },
            { status: { $nin: ["approved", "submitted", "returned"] }, date: within },
          ],
        },
      ];
    }

    if (req.query.search) {
      const q = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { expenseNo: { $regex: q, $options: "i" } },
        { "payee.name": { $regex: q, $options: "i" } },
        { "payee.pan": { $regex: q, $options: "i" } },
        { invoiceRef: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
        { head: { $regex: q, $options: "i" } },
      ];
    }

    const user = (req as RbacRequest).adminUser;
    filter = applyScopeFilter(filter, user, "workAreaId");

    // The figures above the list follow its filters but not its tab, so they stay the same from tab to tab.
    const { status: _status, "payment.status": _payment, reconciledAt: _reconciled, ...statsFilter } = filter;
    const [expenses, total, stats] = await Promise.all([
      Expense.find(filter).sort({ date: -1 }).skip(skip).limit(limit).lean(),
      Expense.countDocuments(filter),
      Expense.aggregate([
        { $match: statsFilter },
        {
          $group: {
            _id: null,
            // Spend is what was approved. Waiting, returned, rejected and cancelled vouchers are not spend.
            totalPaise: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, "$amountPaise", 0] } },
            pendingCount: {
              $sum: { $cond: [{ $eq: ["$status", "submitted"] }, 1, 0] },
            },
            pendingPaise: {
              $sum: { $cond: [{ $eq: ["$status", "submitted"] }, "$amountPaise", 0] },
            },
            approvedUnpaidCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "approved"] },
                      { $eq: ["$payment.status", "unpaid"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            approvedUnpaidPaise: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "approved"] },
                      { $eq: ["$payment.status", "unpaid"] },
                    ],
                  },
                  "$amountPaise",
                  0,
                ],
              },
            },
            paidPaise: {
              $sum: { $cond: [{ $and: [{ $eq: ["$status", "approved"] }, { $eq: ["$payment.status", "paid"] }] }, "$amountPaise", 0] },
            },
          },
        },
      ]),
    ]);

    const statSummary = stats[0] || {
      totalPaise: 0,
      pendingCount: 0,
      pendingPaise: 0,
      approvedUnpaidCount: 0,
      approvedUnpaidPaise: 0,
      paidPaise: 0,
    };

    res.json({
      success: true,
      data: expenses.map((e) => ({
        ...e,
        amount: Math.round(e.amountPaise / 100),
        lifecycle: expenseLifecycle(e),
      })),
      stats: {
        totalAmount: Math.round(statSummary.totalPaise / 100),
        pendingCount: statSummary.pendingCount,
        pendingAmount: Math.round(statSummary.pendingPaise / 100),
        unpaidCount: statSummary.approvedUnpaidCount,
        unpaidAmount: Math.round(statSummary.approvedUnpaidPaise / 100),
        paidAmount: Math.round(statSummary.paidPaise / 100),
      },
      pagination: { total, page, limit, pages: Math.ceil(total / limit) || 1 },
    });
  } catch (error: any) {
    console.error("listExpenses error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch expenses",
      error: error.message,
    });
  }
}

/**
 * 3. Review Expense (Approve, Return, or Reject)
 * Enforces separation of duties: creator cannot approve own voucher.
 */
export async function reviewExpense(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { action, comments } = req.body; // action: "approve" | "return" | "reject"

    const expense = await Expense.findById(id);
    if (!expense) {
      res.status(404).json({ success: false, message: "Expense voucher not found" });
      return;
    }

    const actor = getActor(req);
    const reviewer = actor.name || actor.email;

    // Separation of Duties Check: Creator cannot approve or reject their own expense (NO superadmin bypass)
    const sodCheck = checkSeparationOfDuties(
      action === "approve" ? "approve" : "reject",
      actor,
      expense,
      req.body.breakGlassReason
    );
    if (!sodCheck.allowed) {
      res.status(403).json({
        success: false,
        message: sodCheck.reason,
      });
      return;
    }

    if (action === "approve") {
      expense.status = "approved";
      expense.approval = {
        status: "approved",
        reviewedBy: reviewer,
        reviewedAt: new Date(),
        comments: comments || "Approved for disbursement",
      };
    } else if (action === "return") {
      expense.status = "returned";
      expense.approval = {
        status: "returned",
        reviewedBy: reviewer,
        reviewedAt: new Date(),
        comments: comments || "Returned for corrections or invoice re-upload",
      };
    } else if (action === "reject") {
      expense.status = "rejected";
      expense.approval = {
        status: "rejected",
        reviewedBy: reviewer,
        reviewedAt: new Date(),
        comments: comments || "Rejected by finance approver",
      };
    } else {
      res.status(400).json({ success: false, message: "Invalid review action" });
      return;
    }

    await expense.save();

    await logAudit({
      req,
      action: action === "approve" ? "finance.expense:approve" : "finance.expense:reject",
      resourceType: "expense",
      resourceId: expense._id.toString(),
      severity: action === "approve" ? "info" : "warning",
      reason: comments || `Voucher ${action}d by ${reviewer}`,
    });

    res.json({
      success: true,
      message: `Expense voucher ${expense.expenseNo} marked as ${expense.status}`,
      data: expense,
    });
  } catch (error: any) {
    console.error("reviewExpense error:", error);
    res.status(500).json({ success: false, message: "Failed to review expense", error: error.message });
  }
}

/**
 * 4. Record Payment for Approved Expense
 * Marks payment status as "paid", creates Ledger debit, and updates budget spentPaise.
 */
export async function recordPayment(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const {
      paymentDate,
      paymentMethod = "Bank Transfer",
      reference, // UTR or Cheque number
      bankAccountId,
    } = req.body;

    const expense = await Expense.findById(id);
    if (!expense) {
      res.status(404).json({ success: false, message: "Expense voucher not found" });
      return;
    }

    if (expense.status !== "approved") {
      res.status(400).json({
        success: false,
        message: `Cannot record payment for expense in '${expense.status}' status. Voucher must be approved first.`,
      });
      return;
    }

    const actor = getActor(req);

    // Separation of Duties Check: Creator cannot disburse/record payment for their own expense
    const sodCheck = checkSeparationOfDuties("pay", actor, expense, req.body.breakGlassReason);
    if (!sodCheck.allowed) {
      res.status(403).json({
        success: false,
        message: sodCheck.reason,
      });
      return;
    }

    const payDate = paymentDate ? new Date(paymentDate) : new Date();
    if (Number.isNaN(payDate.getTime())) {
      res.status(400).json({ success: false, message: "Invalid payment date" });
      return;
    }
    if (istDay(payDate) > istDay(new Date())) {
      res.status(400).json({ success: false, message: "The payment date is in the future. Record the payment once the money is sent or the cheque is given." });
      return;
    }
    if (paymentMethod !== "Cash" && !String(reference || "").trim()) {
      res.status(400).json({ success: false, message: "Payment reference (UTR / cheque number) is required" });
      return;
    }

    // Atomic unpaid → paid switch: a double click or retry can never pay (or book budget) twice.
    const paid = await Expense.findOneAndUpdate(
      { _id: expense._id, status: "approved", "payment.status": { $ne: "paid" } },
      {
        $set: {
          payment: {
            status: "paid",
            date: payDate,
            method: paymentMethod,
            reference: String(reference || "").trim() || `CASH-${Date.now()}`,
            bankAccountId: bankAccountId || undefined,
            recordedBy: actor.name || actor.email,
            recordedAt: new Date(),
          },
        },
      },
      { new: true }
    );
    if (!paid) {
      res.status(409).json({ success: false, message: "Payment is already recorded for this voucher" });
      return;
    }
    expense.payment = paid.payment;

    // Dual-entry Ledger Post: Debit expense (booked in the FY of the payment date)
    try {
      const fy = financialYearOf(payDate);
      const month = monthKeyOf(payDate);
      const txnNo = await getNextTransactionNo(payDate.getFullYear());

      await LedgerEntry.create({
        entryNo: txnNo,
        effectiveDate: payDate,
        postedAt: new Date(),
        fy,
        month,
        direction: "debit",
        amountPaise: expense.amountPaise,
        type: "expense",
        head: expense.head,
        sourceType: "expense",
        sourceId: expense._id,
        workAreaId: expense.workAreaId,
        initiativeId: expense.initiativeId,
        fundType: expense.fundingSource && expense.fundingSource !== "general" ? "restricted" : "general",
        paymentMethod,
        bankAccountId: bankAccountId || undefined,
        idempotencyKey: `pay_exp_${expense.expenseNo}`,
        createdBy: actor.name || actor.email,
      });
    } catch (ledgerErr: any) {
      // Spending is counted from the ledger, so a payment without its entry is taken back and can be recorded again.
      if (ledgerErr?.code !== 11000) {
        await Expense.updateOne({ _id: expense._id }, { $set: { payment: { status: "unpaid", method: paymentMethod } } });
        throw ledgerErr;
      }
    }

    await logAudit({
      req,
      action: "finance.expense:pay",
      resourceType: "expense",
      resourceId: expense._id.toString(),
      reason: `Payment disbursed by ${actor.name} (${actor.email})`,
    });

    // Budget Utilization Update: Increment spentPaise on the payment's FY budget
    try {
      const fy = financialYearOf(payDate);
      await Budget.findOneAndUpdate(
        { fy, workAreaId: expense.workAreaId },
        { $inc: { spentPaise: expense.amountPaise } }
      );
    } catch (budgetErr) {
      console.warn("Budget spentPaise update warning:", budgetErr);
    }

    res.json({
      success: true,
      message: `Payment of ₹${Math.round(expense.amountPaise / 100).toLocaleString("en-IN")} recorded successfully for ${expense.expenseNo}`,
      data: expense,
    });
  } catch (error: any) {
    console.error("recordPayment error:", error);
    res.status(500).json({ success: false, message: "Failed to record payment", error: error.message });
  }
}

/**
 * 5. Reverse / Cancel Expense
 */
export async function reverseExpense(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const expense = await Expense.findById(id);
    if (!expense) {
      res.status(404).json({ success: false, message: "Expense voucher not found" });
      return;
    }

    const actor = getActor(req);

    // Separation of Duties Check: Creator cannot reverse their own expense
    const sodCheck = checkSeparationOfDuties("reverse", actor, expense, req.body.breakGlassReason);
    if (!sodCheck.allowed) {
      res.status(403).json({
        success: false,
        message: sodCheck.reason,
      });
      return;
    }

    if (expense.status === "cancelled") {
      res.status(409).json({ success: false, message: "This voucher is already cancelled." });
      return;
    }

    const wasPaid = expense.payment?.status === "paid";
    expense.status = "cancelled";
    expense.approval = {
      status: "cancelled",
      reviewedBy: actor.name || actor.email,
      reviewedAt: new Date(),
      comments: reason || "Expense cancelled and reversed",
    };

    // If it was already paid and ledgered, post an offsetting credit reversal. It comes first: without it the
    // voucher stays as it is, so that the ledger and the register never disagree.
    if (wasPaid) {
      try {
        const now = new Date();
        const fy = financialYearOf(now);
        const month = monthKeyOf(now);
        const txnNo = await getNextTransactionNo(now.getFullYear());

        await LedgerEntry.create({
          entryNo: txnNo,
          effectiveDate: now,
          postedAt: now,
          fy,
          month,
          direction: "credit",
          amountPaise: expense.amountPaise,
          type: "reversal",
          head: `Reversal of ${expense.head} (${expense.expenseNo})`,
          sourceType: "expense",
          sourceId: expense._id,
          workAreaId: expense.workAreaId,
          initiativeId: expense.initiativeId,
          fundType: "general",
          paymentMethod: expense.payment?.method,
          idempotencyKey: `rev_exp_${expense.expenseNo}`,
          createdBy: actor.name || actor.email,
        });

        // Decrement spentPaise in Budget
        await Budget.findOneAndUpdate(
          { fy, workAreaId: expense.workAreaId },
          { $inc: { spentPaise: -expense.amountPaise } }
        );
      } catch (revErr: any) {
        if (revErr?.code !== 11000) throw revErr;
      }
    }

    await expense.save();

    await logAudit({
      req,
      action: "finance.expense:reverse",
      resourceType: "expense",
      resourceId: expense._id.toString(),
      severity: "high",
      reason: reason || `Expense cancelled and reversed by ${actor.name}`,
    });

    res.json({
      success: true,
      message: `Expense ${expense.expenseNo} cancelled successfully`,
      data: expense,
    });
  } catch (error: any) {
    console.error("reverseExpense error:", error);
    res.status(500).json({ success: false, message: "Failed to reverse expense", error: error.message });
  }
}

/**
 * 6. Get Budgets vs Actual Spend for FY
 */
export async function getBudgets(req: Request, res: Response): Promise<void> {
  try {
    const fy = (req.query.fy as string) || getCurrentFinancialYear();

    const dbBudgets = await Budget.find({ fy }).lean();

    // Spent is what was paid in the year. What was still to be paid at its end is shown beside it.
    const range = financialYearRange(fy);
    const [spendMap, payables] = await Promise.all([
      yearSpend(fy),
      range && range.from <= new Date()
        ? Expense.aggregate([{ $match: payableAt(range.to) }, { $group: { _id: "$workAreaId", paise: { $sum: "$amountPaise" } } }])
        : [],
    ]);
    const payableMap = new Map<string, number>();
    for (const { _id, paise } of payables) payableMap.set(normalizeWorkArea(_id), (payableMap.get(normalizeWorkArea(_id)) || 0) + paise);

    let totalAllocated = 0;
    let totalSpent = 0;
    let totalPayable = 0;
    const areas = spendMap.has("GEN") || payableMap.has("GEN") || dbBudgets.some((b) => b.workAreaId === "GEN") ? [...WORK_AREAS, GENERAL_FUND] : WORK_AREAS;
    const sectorBudgets = areas.map((area) => {
      const own = dbBudgets.filter((b) => normalizeWorkArea(b.workAreaId) === area.code);
      const allocated = Math.round(own.reduce((sum, b) => sum + b.allocatedPaise, 0) / 100);
      const spent = Math.round((spendMap.get(area.code) || 0) / 100);
      totalAllocated += allocated;
      const payable = Math.round((payableMap.get(area.code) || 0) / 100);
      totalSpent += spent;
      totalPayable += payable;
      return {
        code: area.code,
        name: area.name,
        allocated,
        spent,
        // Approved, but not paid yet: not part of "spent".
        payable,
        // Below zero when more was spent than planned.
        remaining: allocated - spent,
        utilization: allocated > 0 ? Math.round((spent / allocated) * 100) : 0,
        // No budget entered yet: shown as such, not as a made-up figure.
        isSet: own.length > 0,
        status: own[0]?.status || "draft",
      };
    });
    const totalRemaining = totalAllocated - totalSpent;
    const overallUtilization = totalAllocated > 0 ? Math.round((totalSpent / totalAllocated) * 100) : 0;

    res.json({
      success: true,
      fy,
      summary: {
        totalAllocated,
        totalSpent,
        totalPayable,
        totalRemaining,
        overallUtilization,
      },
      sectorBudgets,
    });
  } catch (error: any) {
    console.error("getBudgets error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch budgets", error: error.message });
  }
}

/**
 * 7. Configure / Update Budget for a Work Area
 */
export async function setBudget(req: Request, res: Response): Promise<void> {
  try {
    const { fy, workAreaId, allocatedAmount, initiativeId } = req.body;

    if (!fy || !workAreaId || allocatedAmount === undefined) {
      res.status(400).json({ success: false, message: "FY, workAreaId, and allocatedAmount are required" });
      return;
    }

    const allocatedPaise = Math.round(Number(allocatedAmount) * 100);
    const actor = getActor(req);

    const budget = await Budget.findOneAndUpdate(
      { fy, workAreaId: workAreaId.toUpperCase(), initiativeId: initiativeId || null },
      {
        fy,
        workAreaId: workAreaId.toUpperCase(),
        initiativeId: initiativeId || undefined,
        allocatedPaise,
        status: "approved",
        approvedBy: actor.name || actor.email,
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    await logAudit({
      req,
      action: "finance.budget:edit",
      resourceType: "budget",
      resourceId: `${workAreaId}_${fy}`,
      severity: "info",
      after: { fy, workAreaId, allocatedAmount: Number(allocatedAmount) },
      reason: `Budget updated by ${actor.name}`,
    });

    res.json({
      success: true,
      message: `Budget updated successfully for ${workAreaId} (FY ${fy})`,
      data: budget,
    });
  } catch (error: any) {
    console.error("setBudget error:", error);
    res.status(500).json({ success: false, message: "Failed to update budget", error: error.message });
  }
}
