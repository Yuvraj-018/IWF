import { Request, Response } from "express";
import { Types } from "mongoose";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { ProgrammeInitiative, INITIATIVE_STATUSES } from "../models/ProgrammeInitiative.js";
import { ProgrammeUpdate } from "../models/ProgrammeUpdate.js";
import { Expense } from "../models/Expense.js";
import { invalidateCache } from "../middlewares/cache.js";
import { RbacRequest } from "../middlewares/rbac.js";
import { getActor, logAudit } from "../services/auditService.js";
import { csvFile } from "../utils/csv.js";
import { istDay, istDayRange } from "../utils/dateUtils.js";
import { checkSeparationOfDuties } from "../services/separationOfDuties.js";
import { isOffice, LEGACY_WORK_AREA_ALIASES, workAreaName } from "../config/financeTaxonomy.js";

/** Spec code for a sector, accepting the older non-standard codes. */
const specSector = (value: unknown) => {
  const code = String(value || "").trim().toUpperCase();
  return LEGACY_WORK_AREA_ALIASES[code] || code;
};
/** The spec code plus any legacy codes that mean the same sector (for filtering old records). */
const sectorVariants = (value: unknown) => {
  const code = specSector(value);
  return [code, ...Object.keys(LEGACY_WORK_AREA_ALIASES).filter((k) => LEGACY_WORK_AREA_ALIASES[k] === code)];
};

const allowedStatuses = new Set<string>(INITIATIVE_STATUSES);

function isUnrestricted(req: RbacRequest): boolean {
  const user = req.adminUser;
  return !user || user.roles.includes("super_admin") || user.permissionsSet.has("*");
}

function scopeFilter(req: RbacRequest): Record<string, unknown> {
  if (isUnrestricted(req)) return {};
  const areas = req.adminUser?.scope.workAreas || [];
  return areas.length > 0 ? { sectorCode: { $in: areas.flatMap((area) => sectorVariants(area)) } } : {};
}

function inScope(req: RbacRequest, sectorCode: string): boolean {
  if (isUnrestricted(req)) return true;
  const areas = (req.adminUser?.scope.workAreas || []).map((a) => specSector(a));
  return areas.length === 0 || areas.includes(specSector(sectorCode));
}

function toStringList(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  const list = Array.isArray(value) ? value : String(value).split("\n");
  return list.map((v) => String(v).trim()).filter(Boolean).slice(0, 30);
}

function actorLabel(req: RbacRequest): string {
  const actor = getActor(req);
  return actor.email || actor.name || "staff";
}

/**
 * Published initiatives of the website, with their newest approved public update (GET /public/programmes?sector=EDU).
 * Only what is meant for visitors: no budget, spending, staff names, documents or review notes.
 */
export async function listPublicProgrammes(req: Request, res: Response): Promise<void> {
  try {
    const initiatives = await ProgrammeInitiative.find({
      publicationStatus: "published",
      status: { $nin: ["Proposed", "Archived"] },
      ...(req.query.sector ? { sectorCode: { $in: sectorVariants(req.query.sector) } } : {}),
    })
      .sort({ status: 1, lastUpdateAt: -1, createdAt: -1 })
      .limit(60)
      .select(
        "title code sector sectorCode location status progressPct targetBeneficiaries targetCommunity startDate endDate shortDescription publicDescription challenges approach objectives keyActivities expectedOutcomes projects imageUrl updatedAt"
      )
      .lean();
    const updates = await ProgrammeUpdate.aggregate([
      { $match: { initiativeId: { $in: initiatives.map((i) => i._id) }, status: "approved", isPublic: true, supersededAt: { $exists: false } } },
      { $sort: { periodTo: -1 } },
      { $group: { _id: "$initiativeId", latest: { $first: "$$ROOT" } } },
    ]);
    const latest = new Map(updates.map((u) => [String(u._id), u.latest]));
    res.json({
      success: true,
      data: initiatives.map(({ _id, updatedAt, ...i }) => {
        const u = latest.get(String(_id));
        return {
          id: String(_id),
          ...i,
          sectorCode: specSector(i.sectorCode),
          lastUpdated: u && u.reviewedAt > updatedAt ? u.reviewedAt : updatedAt,
          update: u
            ? {
                periodFrom: u.periodFrom,
                periodTo: u.periodTo,
                activities: u.activities,
                outputs: u.outputs,
                outcomes: u.outcomes,
                targetsResults: u.targetsResults,
                beneficiariesReached: u.beneficiariesReached,
                countingMethod: u.countingMethod,
                location: u.location,
                nextSteps: u.nextSteps,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error("listPublicProgrammes error:", error);
    res.status(500).json({ success: false, message: "Failed to load programmes." });
  }
}

export async function listInitiatives(req: RbacRequest, res: Response): Promise<void> {
  try {
    const filter: Record<string, unknown> = { ...scopeFilter(req) };
    if (req.query.sectorCode && req.query.sectorCode !== "all") {
      filter.sectorCode = { $in: sectorVariants(req.query.sectorCode) };
    }
    if (req.query.status && req.query.status !== "all") {
      filter.status = String(req.query.status);
    }
    if (req.query.search) {
      const search = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { code: { $regex: search, $options: "i" } },
        { leadOfficer: { $regex: search, $options: "i" } },
      ];
    }
    const paging = readPagination(req);
    if (!paging) {
      const data = await ProgrammeInitiative.find(filter).sort({ createdAt: -1 }).limit(500).lean();
      res.json({ success: true, data });
      return;
    }
    const [data, total] = await Promise.all([
      ProgrammeInitiative.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
      ProgrammeInitiative.countDocuments(filter),
    ]);
    res.json({ success: true, data, pagination: paginationMeta(paging, total) });
  } catch (error) {
    console.error("listInitiatives error:", error);
    res.status(500).json({ success: false, message: "Failed to load programme initiatives." });
  }
}

/** Fields shared by create and edit. Finance figures are planning values only. */
function readInitiativeFields(body: any): { fields: Record<string, unknown>; error?: string } {
  const fields: Record<string, unknown> = {};
  const text = (key: string, max = 2000) => {
    if (body[key] !== undefined) fields[key] = String(body[key] ?? "").trim().slice(0, max);
  };
  text("title", 200);
  text("sector", 120);
  text("leadOfficer", 120);
  text("location", 200);
  text("shortDescription", 400);
  text("publicDescription", 6000);
  text("imageUrl", 1000);
  text("targetCommunity", 400);
  text("challenges", 4000);
  text("approach", 4000);
  if (body.code !== undefined) fields.code = String(body.code).trim().toUpperCase() || undefined;
  if (body.sectorCode !== undefined) fields.sectorCode = specSector(body.sectorCode);
  if (body.office !== undefined) {
    if (body.office && !isOffice(body.office)) return { fields, error: "Unknown office." };
    fields.office = body.office || undefined;
  }
  if (body.status !== undefined) {
    if (!allowedStatuses.has(body.status)) return { fields, error: "Invalid initiative status." };
    fields.status = body.status;
  }
  if (body.publicationStatus !== undefined) {
    if (!["draft", "published"].includes(body.publicationStatus)) return { fields, error: "Invalid publication status." };
    fields.publicationStatus = body.publicationStatus;
  }
  for (const key of ["targetBeneficiaries", "allocatedBudget"]) {
    if (body[key] !== undefined) {
      const n = Number(body[key]);
      if (!Number.isFinite(n) || n < 0) return { fields, error: `${key} must be zero or more.` };
      fields[key] = n;
    }
  }
  if (body.progressPct !== undefined) {
    const n = Number(body.progressPct);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { fields, error: "Progress must be between 0 and 100." };
    fields.progressPct = n;
  }
  for (const key of ["startDate", "endDate"]) {
    if (body[key] !== undefined) fields[key] = body[key] ? new Date(body[key]) : undefined;
  }
  for (const key of ["objectives", "keyActivities", "expectedOutcomes", "projects", "documentUrls"]) {
    const list = toStringList(body[key]);
    if (list) fields[key] = list;
  }
  return { fields };
}

export async function createInitiative(req: RbacRequest, res: Response): Promise<void> {
  try {
    const { fields, error } = readInitiativeFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }
    if (!fields.title || !fields.sector || !fields.sectorCode || !fields.leadOfficer) {
      res.status(400).json({ success: false, message: "Title, sector, sector code and lead officer are required." });
      return;
    }
    if (!inScope(req, String(fields.sectorCode))) {
      res.status(403).json({ success: false, message: "Initiative is outside your assigned work area." });
      return;
    }

    // Publishing on the website is a separate permission, for a new initiative too.
    if (fields.publicationStatus === "published" && !isUnrestricted(req) && !req.adminUser?.permissionsSet.has("programme.initiative:publish")) {
      res.status(403).json({ success: false, message: "You do not have permission to publish initiatives." });
      return;
    }

    const initiative = await ProgrammeInitiative.create({
      targetBeneficiaries: 0,
      allocatedBudget: 0,
      status: "Active",
      ...fields,
      createdBy: req.adminUser?.id,
      updatedBy: actorLabel(req),
    });
    invalidateCache("programmes");
    await logAudit({
      req,
      actor: getActor(req),
      action: "programme.initiative:create",
      resourceType: "programme_initiative",
      resourceId: initiative.id,
      outcome: "success",
      after: initiative.toObject(),
    });
    res.status(201).json({ success: true, data: initiative });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(409).json({ success: false, message: "An initiative with this code already exists." });
      return;
    }
    console.error("createInitiative error:", error);
    res.status(500).json({ success: false, message: "Failed to create programme initiative." });
  }
}

/**
 * Edit an initiative's details, status or public content.
 * Never touches ledger, budget or expense records: a public description change has no
 * financial effect, as the spec requires.
 */
export async function updateInitiative(req: RbacRequest, res: Response): Promise<void> {
  try {
    const initiative = await ProgrammeInitiative.findById(req.params.id);
    if (!initiative) {
      res.status(404).json({ success: false, message: "Initiative not found." });
      return;
    }
    if (!inScope(req, initiative.sectorCode)) {
      res.status(403).json({ success: false, message: "Initiative is outside your assigned work area." });
      return;
    }
    const { fields, error } = readInitiativeFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }
    if (fields.sectorCode && !inScope(req, String(fields.sectorCode))) {
      res.status(403).json({ success: false, message: "Target work area is outside your scope." });
      return;
    }
    // Publishing on the website is a separate permission.
    if (
      fields.publicationStatus &&
      fields.publicationStatus !== initiative.publicationStatus &&
      !isUnrestricted(req) &&
      !req.adminUser?.permissionsSet.has("programme.initiative:publish")
    ) {
      res.status(403).json({ success: false, message: "You do not have permission to publish initiatives." });
      return;
    }

    const before = initiative.toObject();
    initiative.set({ ...fields, updatedBy: actorLabel(req) });
    await initiative.save();
    invalidateCache("programmes");
    await logAudit({
      req,
      actor: getActor(req),
      action: "programme.initiative:edit",
      resourceType: "programme_initiative",
      resourceId: initiative.id,
      outcome: "success",
      before: { status: before.status, publicationStatus: before.publicationStatus, title: before.title },
      after: { status: initiative.status, publicationStatus: initiative.publicationStatus, title: initiative.title },
    });
    res.json({ success: true, data: initiative });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(409).json({ success: false, message: "An initiative with this code already exists." });
      return;
    }
    console.error("updateInitiative error:", error);
    res.status(500).json({ success: false, message: "Failed to update initiative." });
  }
}

// ─── Progress / impact updates ───────────────────────────────────────────────

const UPDATE_TEXTS = [
  "activitiesPlanned", "activities", "outputs", "outcomes", "targetsResults", "countingMethod",
  "location", "challenges", "lessonsLearned", "nextSteps",
] as const;

function readUpdateFields(body: any): { fields: Record<string, unknown>; error?: string } {
  const fields: Record<string, unknown> = {};
  for (const key of UPDATE_TEXTS) {
    if (body[key] !== undefined) fields[key] = String(body[key] ?? "").trim().slice(0, 5000);
  }
  for (const key of ["periodFrom", "periodTo"]) {
    if (body[key] !== undefined) {
      const d = new Date(body[key]);
      if (Number.isNaN(d.getTime())) return { fields, error: "Invalid reporting period date." };
      fields[key] = d;
    }
  }
  if (body.beneficiariesReached !== undefined) {
    const n = Number(body.beneficiariesReached);
    if (!Number.isFinite(n) || n < 0) return { fields, error: "Beneficiaries reached must be zero or more." };
    fields.beneficiariesReached = Math.round(n);
  }
  if (body.progressPct !== undefined && body.progressPct !== "") {
    const n = Number(body.progressPct);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { fields, error: "Progress must be between 0 and 100." };
    fields.progressPct = n;
  }
  if (body.isPublic !== undefined) fields.isPublic = Boolean(body.isPublic);
  const evidence = toStringList(body.evidenceUrls);
  if (evidence) fields.evidenceUrls = evidence;
  return { fields };
}

export async function listInitiativeUpdates(req: RbacRequest, res: Response): Promise<void> {
  try {
    const initiative = await ProgrammeInitiative.findById(req.params.id).select("sectorCode").lean();
    if (!initiative || !inScope(req, initiative.sectorCode)) {
      res.status(404).json({ success: false, message: "Initiative not found." });
      return;
    }
    const [updates, paid] = await Promise.all([
      ProgrammeUpdate.find({ initiativeId: initiative._id }).sort({ periodTo: -1, version: -1 }).limit(100).lean(),
      // What was really spent comes from the expense register, never typed into a report.
      Expense.find({ initiativeId: String(initiative._id), status: "approved", "payment.status": "paid" })
        .select("amountPaise payment.date")
        .limit(5000)
        .lean(),
    ]);
    const spentBetween = (from: Date, to: Date) => {
      const end = new Date(to).getTime() + 24 * 60 * 60 * 1000;
      return (
        paid
          .filter((e) => e.payment.date && new Date(e.payment.date) >= new Date(from) && new Date(e.payment.date).getTime() < end)
          .reduce((sum, e) => sum + e.amountPaise, 0) / 100
      );
    };
    res.json({
      success: true,
      data: updates.map((u) => ({ ...u, spentRupees: spentBetween(u.periodFrom, u.periodTo) })),
      totals: { spentRupees: paid.reduce((sum, e) => sum + e.amountPaise, 0) / 100 },
    });
  } catch (error) {
    console.error("listInitiativeUpdates error:", error);
    res.status(500).json({ success: false, message: "Failed to load programme updates." });
  }
}

/** Approval queue across initiatives (GET /programmes/updates?status=submitted). */
export async function listUpdates(req: RbacRequest, res: Response): Promise<void> {
  try {
    const status = String(req.query.status || "submitted");
    const filter: Record<string, unknown> = { ...scopeFilter(req) };
    if (status !== "all") filter.status = status;
    const paging = readPagination(req, { defaultLimit: 20, maxLimit: 100 });
    const query = ProgrammeUpdate.find(filter)
      .sort({ createdAt: -1 })
      .skip(paging?.skip ?? 0)
      .limit(paging?.limit ?? 100)
      .populate("initiativeId", "title code sectorCode")
      .lean();
    const [data, total] = await Promise.all([query, paging ? ProgrammeUpdate.countDocuments(filter) : Promise.resolve(0)]);
    res.json({ success: true, data, ...(paging ? { pagination: paginationMeta(paging, total) } : {}) });
  } catch (error) {
    console.error("listUpdates error:", error);
    res.status(500).json({ success: false, message: "Failed to load programme updates." });
  }
}

/**
 * What the programmes did in a period, across initiatives (GET /programmes/reports/impact), or as a file with &format=csv.
 * Money comes from the expense register: only bills that are paid.
 */
export async function impactReport(req: RbacRequest, res: Response): Promise<void> {
  try {
    const { sector, status = "approved", from, to, format } = req.query;
    const range = istDayRange(from, to);
    const area = sector && sector !== "all" ? { sectorCode: { $in: sectorVariants(sector) } } : {};
    const scope = { $and: [scopeFilter(req), area] };
    const within = range.from || range.to ? { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) } : null;

    const wanted: Record<string, unknown> = { ...scope, supersededAt: { $exists: false } };
    if (status !== "all") wanted.status = String(status);
    if (within) wanted.periodTo = within;
    const [updates, initiatives] = await Promise.all([
      ProgrammeUpdate.find(wanted)
        .sort({ periodTo: -1 })
        .limit(2000)
        .lean(),
      ProgrammeInitiative.find({ ...scope, status: { $ne: "Archived" } })
        .select("title code sectorCode status progressPct targetBeneficiaries leadOfficer location publicationStatus")
        .sort({ title: 1 })
        .limit(1000)
        .lean(),
    ]);
    const missing = updates.map((u) => u.initiativeId).filter((id) => !initiatives.some((i) => String(i._id) === String(id)));
    const known = [
      ...initiatives,
      ...(missing.length ? await ProgrammeInitiative.find({ _id: { $in: missing } }).select("title code sectorCode status progressPct targetBeneficiaries leadOfficer location publicationStatus").lean() : []),
    ];
    const spent = await Expense.aggregate<{ _id: string; paise: number }>([
      {
        $match: {
          initiativeId: { $in: known.map((i) => String(i._id)) },
          status: "approved",
          "payment.status": "paid",
          ...(within ? { "payment.date": within } : {}),
        },
      },
      { $group: { _id: "$initiativeId", paise: { $sum: "$amountPaise" } } },
    ]);
    const spentOf = new Map(spent.map((s) => [s._id, s.paise / 100]));
    const byId = new Map(known.map((i) => [String(i._id), i]));

    const rows = updates.map((u) => {
      const i = byId.get(String(u.initiativeId));
      return {
        id: String(u._id),
        initiativeId: String(u.initiativeId),
        initiative: i?.title || "Removed initiative",
        code: i?.code || "",
        sectorCode: specSector(u.sectorCode),
        sector: workAreaName(specSector(u.sectorCode)),
        periodFrom: u.periodFrom,
        periodTo: u.periodTo,
        activities: u.activities,
        outputs: u.outputs,
        outcomes: u.outcomes,
        targetsResults: u.targetsResults,
        challenges: u.challenges,
        nextSteps: u.nextSteps,
        location: u.location || i?.location || "",
        peopleReached: u.beneficiariesReached || 0,
        countingMethod: u.countingMethod || "",
        status: u.status,
        submittedBy: u.submittedBy || u.createdBy,
        reviewedBy: u.reviewedBy || "",
      };
    });

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="impact-report-${istDay(new Date())}.csv"`);
      res.send(
        csvFile(
          ["Initiative", "Code", "Work area", "From", "To", "What was done", "Results", "What changed", "People reached", "How counted", "Place", "Difficulties", "Next steps", "Status", "Reported by", "Checked by"],
          rows.map((r) => [
            r.initiative, r.code, r.sector, istDay(r.periodFrom), istDay(r.periodTo), r.activities, r.outputs, r.outcomes, r.peopleReached,
            r.countingMethod, r.location, r.challenges, r.nextSteps, r.status, r.submittedBy, r.reviewedBy,
          ])
        )
      );
      return;
    }

    const reported = new Set(rows.map((r) => r.initiativeId));
    res.json({
      success: true,
      data: {
        rows,
        initiatives: known.map((i) => {
          const own = rows.filter((r) => r.initiativeId === String(i._id));
          return {
            id: String(i._id),
            title: i.title,
            code: i.code || "",
            sectorCode: specSector(i.sectorCode),
            sector: workAreaName(specSector(i.sectorCode)),
            status: i.status,
            published: i.publicationStatus === "published",
            progressPct: i.progressPct || 0,
            target: i.targetBeneficiaries || 0,
            reports: own.length,
            peopleReached: own.reduce((sum, r) => sum + r.peopleReached, 0),
            spentRupees: spentOf.get(String(i._id)) || 0,
          };
        }),
        totals: {
          reports: rows.length,
          initiatives: reported.size,
          peopleReached: rows.reduce((sum, r) => sum + r.peopleReached, 0),
          spentRupees: spent.reduce((sum, s) => sum + s.paise, 0) / 100,
          withoutReport: initiatives.filter((i) => i.status === "Active" && !reported.has(String(i._id))).length,
        },
      },
    });
  } catch (error) {
    console.error("impactReport error:", error);
    res.status(500).json({ success: false, message: "Failed to prepare the impact report." });
  }
}

export async function createUpdate(req: RbacRequest, res: Response): Promise<void> {
  try {
    const initiative = await ProgrammeInitiative.findById(req.params.id).select("sectorCode").lean();
    if (!initiative || !inScope(req, initiative.sectorCode)) {
      res.status(404).json({ success: false, message: "Initiative not found." });
      return;
    }
    const { fields, error } = readUpdateFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }
    if (!fields.periodFrom || !fields.periodTo || !fields.activities) {
      res.status(400).json({ success: false, message: "Reporting period and activities are required." });
      return;
    }
    if ((fields.periodFrom as Date) > (fields.periodTo as Date)) {
      res.status(400).json({ success: false, message: "Reporting period start must be before its end." });
      return;
    }
    const who = actorLabel(req);
    const submitNow = Boolean(req.body?.submit) && Boolean(req.adminUser?.permissionsSet.has("programme.impact:submit") || isUnrestricted(req));
    const update = await ProgrammeUpdate.create({
      ...fields,
      initiativeId: initiative._id,
      sectorCode: initiative.sectorCode,
      createdBy: who,
      status: submitNow ? "submitted" : "draft",
      submittedBy: submitNow ? who : undefined,
      submittedAt: submitNow ? new Date() : undefined,
    });
    await logAudit({
      req,
      actor: getActor(req),
      action: "programme.impact:create",
      resourceType: "programme_update",
      resourceId: update.id,
      outcome: "success",
    });
    res.status(201).json({ success: true, data: update });
  } catch (error) {
    console.error("createUpdate error:", error);
    res.status(500).json({ success: false, message: "Failed to save programme update." });
  }
}

/**
 * Edit an update. Drafts and rejected updates change in place; an approved update is kept
 * as history and the edit becomes a new draft version that supersedes it on approval.
 */
export async function editUpdate(req: RbacRequest, res: Response): Promise<void> {
  try {
    const update = await ProgrammeUpdate.findById(req.params.updateId);
    if (!update || !inScope(req, update.sectorCode)) {
      res.status(404).json({ success: false, message: "Update not found." });
      return;
    }
    if (update.supersededAt) {
      res.status(409).json({ success: false, message: "A newer version of this update exists. Edit that one instead." });
      return;
    }
    if (update.status === "submitted") {
      res.status(409).json({ success: false, message: "This update is awaiting review and cannot be edited." });
      return;
    }
    const { fields, error } = readUpdateFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }
    const who = actorLabel(req);

    if (update.status === "approved") {
      const pending = await ProgrammeUpdate.exists({ supersedes: update._id, status: { $in: ["draft", "submitted"] } });
      if (pending) {
        res.status(409).json({ success: false, message: "A revision of this update is already in progress." });
        return;
      }
      const base = update.toObject();
      const revision = await ProgrammeUpdate.create({
        initiativeId: base.initiativeId,
        sectorCode: base.sectorCode,
        periodFrom: base.periodFrom,
        periodTo: base.periodTo,
        ...Object.fromEntries(UPDATE_TEXTS.map((key) => [key, base[key]])),
        beneficiariesReached: base.beneficiariesReached,
        progressPct: base.progressPct,
        evidenceUrls: base.evidenceUrls,
        isPublic: base.isPublic,
        ...fields,
        status: "draft",
        version: (base.version || 1) + 1,
        supersedes: update._id,
        createdBy: who,
      });
      res.status(201).json({ success: true, data: revision, message: `Saved as version ${revision.version} (draft).` });
      return;
    }

    update.set({ ...fields, status: "draft", reviewComments: update.reviewComments });
    await update.save();
    res.json({ success: true, data: update });
  } catch (error) {
    console.error("editUpdate error:", error);
    res.status(500).json({ success: false, message: "Failed to edit programme update." });
  }
}

export async function submitUpdate(req: RbacRequest, res: Response): Promise<void> {
  try {
    const who = actorLabel(req);
    const update = await ProgrammeUpdate.findOneAndUpdate(
      { _id: req.params.updateId, status: { $in: ["draft", "rejected"] }, supersededAt: { $exists: false }, ...scopeFilter(req) },
      { $set: { status: "submitted", submittedBy: who, submittedAt: new Date() } },
      { new: true }
    );
    if (!update) {
      res.status(409).json({ success: false, message: "Only draft or rejected updates can be submitted." });
      return;
    }
    await logAudit({
      req,
      actor: getActor(req),
      action: "programme.impact:submit",
      resourceType: "programme_update",
      resourceId: update.id,
      outcome: "success",
    });
    res.json({ success: true, data: update });
  } catch (error) {
    console.error("submitUpdate error:", error);
    res.status(500).json({ success: false, message: "Failed to submit programme update." });
  }
}

export async function reviewUpdate(req: RbacRequest, res: Response): Promise<void> {
  try {
    const { action, comments } = req.body || {};
    if (action !== "approve" && action !== "reject") {
      res.status(400).json({ success: false, message: "Action must be approve or reject." });
      return;
    }
    const existing = await ProgrammeUpdate.findById(req.params.updateId).lean();
    if (!existing || existing.status !== "submitted" || !inScope(req, existing.sectorCode)) {
      res.status(409).json({ success: false, message: "This update is not awaiting review." });
      return;
    }
    const actor = getActor(req);
    const sod = checkSeparationOfDuties(action, actor, { createdBy: existing.createdBy, submittedBy: existing.submittedBy }, req.body?.breakGlassReason);
    // The submitter must not approve their own report.
    const submitterIsActor = existing.submittedBy && [actor.email, actor.name, actor.id].includes(existing.submittedBy);
    if (!sod.allowed || (submitterIsActor && !req.body?.breakGlassReason)) {
      res.status(403).json({ success: false, message: sod.reason || "You cannot review an update you submitted." });
      return;
    }
    if (action === "reject" && !String(comments || "").trim()) {
      res.status(400).json({ success: false, message: "Give a reason for returning this update." });
      return;
    }
    const who = actorLabel(req);
    const now = new Date();
    const update = await ProgrammeUpdate.findOneAndUpdate(
      { _id: existing._id, status: "submitted" },
      {
        $set: {
          status: action === "approve" ? "approved" : "rejected",
          reviewedBy: who,
          reviewedAt: now,
          reviewComments: comments ? String(comments).slice(0, 2000) : undefined,
        },
      },
      { new: true }
    );
    if (!update) {
      res.status(409).json({ success: false, message: "This update was already reviewed." });
      return;
    }
    if (action === "approve") {
      const writes: Promise<unknown>[] = [];
      if (update.supersedes) {
        writes.push(ProgrammeUpdate.updateOne({ _id: update.supersedes }, { $set: { supersededAt: now } }));
      }
      const initiativeSet: Record<string, unknown> = { lastUpdateAt: now };
      if (typeof update.progressPct === "number") initiativeSet.progressPct = update.progressPct;
      writes.push(ProgrammeInitiative.updateOne({ _id: update.initiativeId as Types.ObjectId }, { $set: initiativeSet }));
      await Promise.all(writes);
      invalidateCache("programmes");
    }
    await logAudit({
      req,
      actor,
      action: action === "approve" ? "programme.impact:approve" : "programme.impact:reject",
      resourceType: "programme_update",
      resourceId: update.id,
      outcome: "success",
      reason: comments,
    });
    res.json({ success: true, data: update });
  } catch (error) {
    console.error("reviewUpdate error:", error);
    res.status(500).json({ success: false, message: "Failed to review programme update." });
  }
}
