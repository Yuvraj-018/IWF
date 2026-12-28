import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { PublicSnapshot } from "../models/PublicSnapshot.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";
import { normalizeWorkArea, workAreaName } from "../config/financeTaxonomy.js";
import { INCOME_TYPES, financialYearRange } from "../services/reportService.js";
import { getActor, logAudit } from "../services/auditService.js";
import { ProgrammeUpdate } from "../models/ProgrammeUpdate.js";

const FY_PATTERN = /^(\d{4})-(\d{2})$/;

function fyRange(fy: string): { from: Date; to: Date } | null {
  const m = FY_PATTERN.exec(fy);
  if (!m) return null;
  const start = Number(m[1]);
  return Number(m[2]) === (start + 1) % 100 ? financialYearRange(fy) : null;
}

/**
 * 1. Generate a transparency snapshot (draft) from the ledger for one financial year.
 *
 * Figures follow the spec's labels: received, spent, committed and reconciled are kept apart,
 * nothing is called "available funds", and no number is invented when data is missing.
 * The snapshot is saved unpublished; publishing is a separate re-authenticated toggle.
 */
export async function publishSnapshot(req: Request, res: Response): Promise<void> {
  try {
    const { fy, title, notes } = req.body || {};
    const range = typeof fy === "string" ? fyRange(fy) : null;
    if (!range) {
      res.status(400).json({ success: false, message: "Financial year must look like 2025-26" });
      return;
    }
    const actor = getActor(req);
    const generatedBy = actor.email || actor.name || "finance_approver";

    // One pass over the year's ledger: income, refunds, spend (net of reversals) and reconciliation.
    const [ledger] = await LedgerEntry.aggregate([
      { $match: { fy } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                receivedPaise: {
                  $sum: { $cond: [{ $and: [{ $eq: ["$direction", "credit"] }, { $in: ["$type", INCOME_TYPES] }] }, "$amountPaise", 0] },
                },
                reconciledPaise: {
                  $sum: {
                    $cond: [
                      { $and: [{ $eq: ["$direction", "credit"] }, { $in: ["$type", INCOME_TYPES] }, { $eq: ["$reconciliation.status", "reconciled"] }] },
                      "$amountPaise",
                      0,
                    ],
                  },
                },
                // A refund the bank turned down comes back as a credit.
                refundsPaise: {
                  $sum: {
                    $cond: [
                      { $eq: ["$type", "refund"] },
                      { $cond: [{ $eq: ["$direction", "debit"] }, "$amountPaise", { $multiply: ["$amountPaise", -1] }] },
                      0,
                    ],
                  },
                },
              },
            },
          ],
          sectors: [
            { $match: { sourceType: "expense", type: { $in: ["expense", "reversal"] } } },
            {
              $group: {
                _id: { $ifNull: ["$workAreaId", "GEN"] },
                spentPaise: { $sum: { $cond: [{ $eq: ["$direction", "debit"] }, "$amountPaise", { $multiply: ["$amountPaise", -1] }] } },
              },
            },
          ],
        },
      },
    ]);
    const totals = ledger?.totals?.[0] || { receivedPaise: 0, reconciledPaise: 0, refundsPaise: 0 };
    const sectorRows = (ledger?.sectors || []).filter((r: any) => r.spentPaise > 0);
    const totalExpenditurePaise = sectorRows.reduce((sum: number, r: any) => sum + r.spentPaise, 0);
    const sectorSpend = sectorRows
      .map((r: any) => ({
        workAreaId: r._id,
        name: normalizeWorkArea(r._id) === "GEN" ? "General / Administrative" : workAreaName(normalizeWorkArea(r._id)),
        amountRupees: r.spentPaise / 100,
        percentage: totalExpenditurePaise > 0 ? Math.round((r.spentPaise / totalExpenditurePaise) * 100) : 0,
      }))
      .sort((a: any, b: any) => b.amountRupees - a.amountRupees);

    const [committedAgg, donationAgg, reach] = await Promise.all([
      Expense.aggregate([
        { $match: { status: "approved", "payment.status": { $ne: "paid" }, date: { $gte: range.from, $lte: range.to } } },
        { $group: { _id: null, paise: { $sum: "$amountPaise" } } },
      ]),
      Donation.aggregate([
        { $match: { paymentStatus: { $in: ["Success", "Partially Refunded"] }, createdAt: { $gte: range.from, $lte: range.to } } },
        {
          $group: {
            _id: null,
            receipts: { $sum: 1 },
            donors: { $addToSet: { $toLower: "$email" } },
            online: { $sum: { $cond: [{ $eq: ["$paymentMode", "Online"] }, "$amount", 0] } },
            total: { $sum: "$amount" },
          },
        },
        { $project: { receipts: 1, donorCount: { $size: "$donors" }, online: 1, total: 1 } },
      ]),
      // Reach reported in approved programme updates for the year (latest version of each only).
      ProgrammeUpdate.aggregate([
        { $match: { status: "approved", supersededAt: { $exists: false }, periodTo: { $gte: range.from, $lte: range.to } } },
        { $group: { _id: null, reached: { $sum: "$beneficiariesReached" } } },
      ]),
    ]);

    const d = donationAgg[0] || { receipts: 0, donorCount: 0, online: 0, total: 0 };
    const onlineShare = d.total > 0 ? Math.round((d.online / d.total) * 100) : 0;
    const receivedPaise = totals.receivedPaise;
    const netPaise = receivedPaise - totals.refundsPaise - totalExpenditurePaise;
    const snapshotNo = `SNAP-${fy}-${Date.now().toString(36).toUpperCase()}`;

    const snapshot = await PublicSnapshot.create({
      snapshotNo,
      title: title ? String(title).slice(0, 200) : `Financial Summary FY ${fy}`,
      fy,
      periodFrom: range.from,
      periodTo: range.to,
      totalDonationsRupees: receivedPaise / 100,
      totalExpenditureRupees: totalExpenditurePaise / 100,
      netSurplusRupees: netPaise / 100,
      refundsRupees: totals.refundsPaise / 100,
      committedRupees: (committedAgg[0]?.paise || 0) / 100,
      reconciledPercentage: receivedPaise > 0 ? Math.round((totals.reconciledPaise / receivedPaise) * 100) : 0,
      sectorSpend,
      metrics: {
        totalDonorsCount: d.donorCount,
        receiptsIssuedCount: d.receipts,
        impactBeneficiariesCount: reach[0]?.reached || 0,
        onlineSharePercentage: onlineShare,
        offlineSharePercentage: d.total > 0 ? 100 - onlineShare : 0,
      },
      auditNotes: notes ? String(notes).slice(0, 2000) : undefined,
      publishedBy: generatedBy,
      generatedBy,
      isPublished: false,
    });

    await logAudit({
      req,
      action: "finance.transparency:publish",
      resourceType: "transparency_snapshot",
      resourceId: snapshot._id.toString(),
      severity: "high",
      after: { snapshotNo, fy, isPublished: false },
      reason: `Transparency snapshot ${snapshotNo} generated by ${generatedBy} (not yet public)`,
    });

    res.status(201).json({
      success: true,
      message: `Snapshot ${snapshotNo} generated as a draft. Review the figures, then publish it to make it public.`,
      data: snapshot,
    });
  } catch (error: any) {
    console.error("publishSnapshot error:", error);
    res.status(500).json({ success: false, message: "Failed to generate transparency snapshot" });
  }
}

/**
 * 2. List Transparency Snapshots for CMS Admin
 */
export async function listSnapshots(req: Request, res: Response): Promise<void> {
  try {
    const paging = readPagination(req);
    if (!paging) {
      // Bounded even when no page is asked for, so the list can't grow into one huge read.
      const snapshots = await PublicSnapshot.find().sort({ createdAt: -1 }).limit(200).lean();
      res.json({ success: true, data: snapshots });
      return;
    }
    const [snapshots, total] = await Promise.all([
      PublicSnapshot.find().sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
      PublicSnapshot.countDocuments(),
    ]);
    res.json({ success: true, data: snapshots, pagination: paginationMeta(paging, total) });
  } catch (error: any) {
    console.error("listSnapshots error:", error);
    res.status(500).json({ success: false, message: "Failed to list snapshots", error: error.message });
  }
}

/**
 * 3. Toggle Snapshot Published Status
 */
export async function toggleSnapshotPublish(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const snapshot = await PublicSnapshot.findById(id);
    if (!snapshot) {
      res.status(404).json({ success: false, message: "Snapshot not found" });
      return;
    }

    snapshot.isPublished = !snapshot.isPublished;
    if (snapshot.isPublished) {
      const publisher = getActor(req);
      snapshot.publishedAt = new Date();
      snapshot.publishedBy = publisher.email || publisher.name || snapshot.publishedBy;
    }
    await snapshot.save();
    publicSummaryCache = null;

    const actor = getActor(req);
    await logAudit({
      req,
      action: "finance.transparency:toggle",
      resourceType: "transparency_snapshot",
      resourceId: snapshot._id.toString(),
      severity: "warning",
      after: { isPublished: snapshot.isPublished },
      reason: `Snapshot visibility toggled to ${snapshot.isPublished} by ${actor.name}`,
    });

    res.json({
      success: true,
      message: `Snapshot visibility updated: isPublished = ${snapshot.isPublished}`,
      data: snapshot,
    });
  } catch (error: any) {
    console.error("toggleSnapshotPublish error:", error);
    res.status(500).json({ success: false, message: "Failed to toggle snapshot", error: error.message });
  }
}

// Public summary changes only when a snapshot is published, so cache it briefly per instance.
const PUBLIC_SUMMARY_TTL_MS = 5 * 60 * 1000;
let publicSummaryCache: { at: number; body: unknown } | null = null;

/**
 * 4. Public Web Endpoint: Sanitized Financial Transparency Summary
 * Publicly accessible (Zero Auth, Zero PII, Zero Bank Account IDs)
 */
export async function getPublicFinancialSummary(req: Request, res: Response): Promise<void> {
  try {
    const now = Date.now();
    if (publicSummaryCache && now - publicSummaryCache.at < PUBLIC_SUMMARY_TTL_MS) {
      res.json(publicSummaryCache.body);
      return;
    }
    const snapshot = await PublicSnapshot.findOne({ isPublished: true }).sort({ publishedAt: -1 }).lean();

    // Only an approved (published) snapshot is ever shown. No placeholder figures.
    const body = !snapshot
      ? { success: true, data: null, message: "No approved financial summary has been published yet." }
      : {
          success: true,
          data: {
            snapshotNo: snapshot.snapshotNo,
            title: snapshot.title,
            fy: snapshot.fy,
            reportingPeriod: `FY ${snapshot.fy}`,
            periodFrom: snapshot.periodFrom,
            periodTo: snapshot.periodTo,
            totalDonationsReceivedRupees: snapshot.totalDonationsRupees,
            totalExpenditureIncurredRupees: snapshot.totalExpenditureRupees,
            netReserveBalanceRupees: snapshot.netSurplusRupees,
            refundsRupees: snapshot.refundsRupees || 0,
            committedRupees: snapshot.committedRupees || 0,
            reconciledPercentage: snapshot.reconciledPercentage || 0,
            sectorSpendBreakdown: snapshot.sectorSpend,
            metrics: snapshot.metrics,
            auditNotes: snapshot.auditNotes,
            publishedAt: snapshot.publishedAt,
            lastUpdatedAt: snapshot.updatedAt,
            lastAuditedAt: snapshot.publishedAt,
          },
        };
    publicSummaryCache = { at: now, body };
    res.json(body);
  } catch (error: any) {
    console.error("getPublicFinancialSummary error:", error);
    res.status(500).json({ success: false, message: "Failed to load transparency summary", error: error.message });
  }
}
