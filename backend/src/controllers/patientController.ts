import type { Request, Response } from "express";
import { validationMessage } from "../utils/validationMessage.js";
import { paginationMeta, readPagination } from "../utils/pagination.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { csvFile } from "../utils/csv.js";
import { istDay, istDayRange } from "../utils/dateUtils.js";
import { Patient, type IPatient, type PatientOutcome } from "../models/Patient.js";
import { invalidateCache } from "../middlewares/cache.js";
import { holds, type RbacRequest } from "../middlewares/rbac.js";
import { getActor, logAudit } from "../services/auditService.js";
import { checkSeparationOfDuties } from "../services/separationOfDuties.js";
import { NO_MONEY, patientAccounts, patientMoney } from "../services/patientRecords.js";
import { getSignedPrivateUrl } from "../services/r2Service.js";

const PRIVATE_FILE = /^\/api\/upload\/private\/(islah\/patients\/[^?#]+)$/;
const NOT_REMOVED = { archivedAt: { $exists: false } };
const today = () => istDay(new Date());

export const OUTCOMES: Record<PatientOutcome, string> = {
  treated: "Treatment completed",
  recovering: "Discharged, still recovering",
  passed_away: "Patient passed away",
  withdrawn: "Family withdrew the request",
  other: "Other",
};

function fail(res: Response, status: number, message: string): void {
  res.status(status).json({ success: false, message });
}

function broken(res: Response, where: string, error: unknown): void {
  const invalid = validationMessage(error);
  if (invalid) return fail(res, 400, invalid);
  console.error(`${where} error:`, error);
  fail(res, 500, "Internal server error");
}

const actorName = (req: Request) => {
  const actor = getActor(req);
  return actor.email || actor.name || "staff";
};

const audit = (req: Request, action: string, slug: string, more: { before?: unknown; after?: unknown; reason?: string } = {}) =>
  logAudit({ req, action: `cms.patient:${action}`, resourceType: "patient", resourceId: slug, ...more });

// ─── Website ─────────────────────────────────────────────────────────────────

/** What visitors get: no private files, no closing notes, no staff names. */
function publicCase(patient: any) {
  const { closing, pastClosings, removedDocuments, archivedAt, archivedBy, archiveReason, createdBy, updatedBy, documents, ...rest } = patient;
  const closed = rest.status === "Closed" && closing?.status === "approved" && closing.publicReport;
  return {
    ...rest,
    documents: (documents || []).map((d: any, i: number) => {
      const { fileUrl, ...shown } = d;
      if (!d.public || !fileUrl) return shown;
      return { ...shown, fileUrl: PRIVATE_FILE.test(fileUrl) ? `/patients/${rest.slug}/documents/${i}` : fileUrl };
    }),
    ...(closed
      ? {
          closing: {
            closedOn: closing.closedOn,
            outcome: OUTCOMES[closing.outcome as PatientOutcome],
            summary: closing.summary,
            receivedRupees: closing.accounts?.receivedRupees,
            paidRupees: closing.accounts?.paidRupees,
          },
        }
      : {}),
  };
}

/** A closed case stays on the website only when its closing report was approved for it. */
const onWebsite = (p: any) => !p.archivedAt && (p.status !== "Closed" || Boolean(p.closing?.status === "approved" && p.closing.publicReport));

export async function listPatients(req: Request, res: Response): Promise<void> {
  try {
    const query: Record<string, any> = { status: "Active", ...NOT_REMOVED };
    if (req.query.urgent !== undefined) query.urgent = req.query.urgent === "true";
    const find = () => Patient.find(query).sort({ urgent: -1, createdAt: -1 });

    const paging = readPagination(req);
    if (!paging) {
      const patients = await find().lean();
      res.json({ success: true, count: patients.length, data: patients.map(publicCase) });
      return;
    }
    const [patients, total] = await Promise.all([find().skip(paging.skip).limit(paging.limit).lean(), Patient.countDocuments(query)]);
    res.json({ success: true, count: patients.length, data: patients.map(publicCase), pagination: paginationMeta(paging, total) });
  } catch (error) {
    broken(res, "listPatients", error);
  }
}

export async function getPatientBySlug(req: Request, res: Response): Promise<void> {
  try {
    const patient = await Patient.findOne({ slug: String(req.params.slug) }).lean();
    if (!patient || !onWebsite(patient)) return fail(res, 404, "Patient case not found");
    res.json({ success: true, patient: publicCase(patient) });
  } catch (error) {
    broken(res, "getPatientBySlug", error);
  }
}

/** A file marked "show on website": sent through a link that works for a few minutes. */
export async function openPublicDocument(req: Request, res: Response): Promise<void> {
  try {
    const patient = await Patient.findOne({ slug: String(req.params.slug) }).select("status archivedAt closing documents").lean();
    const doc = patient && onWebsite(patient) ? patient.documents?.[Number(req.params.index)] : undefined;
    const key = doc?.public ? doc.fileUrl?.match(PRIVATE_FILE)?.[1] : undefined;
    if (!key) return fail(res, 404, "Document not found");
    res.setHeader("Cache-Control", "private, no-store");
    res.redirect(getSignedPrivateUrl(decodeURIComponent(key), 900));
  } catch (error) {
    broken(res, "openPublicDocument", error);
  }
}

// ─── Records for staff ───────────────────────────────────────────────────────

const TABS: Record<string, Record<string, any>> = {
  active: { status: "Active", ...NOT_REMOVED },
  completed: { status: "Completed", ...NOT_REMOVED },
  waiting: { "closing.status": "requested", ...NOT_REMOVED },
  closed: { status: "Closed", ...NOT_REMOVED },
  removed: { archivedAt: { $exists: true } },
  all: {},
};

function stateOf(p: any): string {
  if (p.archivedAt) return "Removed";
  if (p.status === "Closed") return "Closed";
  if (p.closing?.status === "requested") return "Waiting to close";
  return p.status === "Completed" ? "Goal met" : "Raising funds";
}

/** Medical papers and identity proofs: for those who work on the case or approve it. */
const seesFiles = (req: RbacRequest) =>
  ["cms.patient:edit", "cms.patient:publish", "cms.patient:view_pii"].some((p) => holds(req.adminUser, p));

function staffCase(req: RbacRequest, p: any) {
  const files = seesFiles(req);
  const hide = (docs: any[] | undefined) => (docs || []).map((d) => (files ? d : { ...d, fileUrl: undefined, hasFile: Boolean(d.fileUrl) }));
  return { ...p, state: stateOf(p), documents: hide(p.documents), removedDocuments: hide(p.removedDocuments) };
}

/** GET /patients/records?tab=closed&search=&from=&to=&page=1, or &format=csv for the whole list. */
export async function listRecords(req: RbacRequest, res: Response): Promise<void> {
  try {
    const tab = TABS[String(req.query.tab)] ? String(req.query.tab) : "all";
    const range = istDayRange(req.query.from, req.query.to);
    const search = String(req.query.search || "").trim().slice(0, 80);
    const words = search ? { $regex: escapeRegex(search), $options: "i" } : null;
    const filter: Record<string, any> = {
      ...TABS[tab],
      ...(range.from || range.to
        ? { createdAt: { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) } }
        : {}),
      ...(words ? { $or: ["name", "disease", "hospital", "verificationId", "slug"].map((k) => ({ [k]: words })) } : {}),
    };

    if (req.query.format === "csv") {
      const rows = await Patient.find(filter).sort({ createdAt: -1 }).limit(5000).lean();
      const money = await patientMoney(rows.map((p) => p.slug));
      await audit(req, "export", tab, { after: { rows: rows.length } });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="patient-cases-${today()}.csv"`);
      res.send(
        csvFile(
          [
            "Case reference", "Patient", "Age", "Gender", "Illness", "Hospital", "Admitted on", "Status", "Registered on", "Needed (INR)",
            "Shown as raised (INR)", "Donations in finance records", "Received (INR)", "Paid for treatment (INR)", "Bills not paid yet (INR)",
            "Balance (INR)", "Closed on", "Outcome", "Closing summary", "Closing asked by", "Closing approved by",
          ],
          rows.map((p) => {
            const m = money.get(p.slug) || NO_MONEY;
            const c = p.status === "Closed" ? p.closing : undefined;
            return [
              p.verificationId, p.name, p.age, p.gender, p.disease, p.hospital, p.admissionDate, stateOf(p), istDay(p.createdAt), p.neededAmount,
              p.raisedAmount || 0, m.donations, m.receivedRupees, m.paidRupees, m.unpaidRupees, m.balanceRupees,
              c?.closedOn || "", c ? OUTCOMES[c.outcome] : "", c?.summary || "", c?.requestedBy || "", c?.reviewedBy || "",
            ];
          })
        )
      );
      return;
    }

    const paging = readPagination(req, { defaultLimit: 18 }) || { page: 1, limit: 18, skip: 0 };
    const [rows, total, ...counts] = await Promise.all([
      Patient.find(filter).sort({ urgent: -1, createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
      Patient.countDocuments(filter),
      ...Object.values(TABS).map((t) => Patient.countDocuments(t)),
    ]);
    const money = await patientMoney(rows.map((p) => p.slug));
    res.json({
      success: true,
      data: rows.map((p) => ({ ...staffCase(req, p), money: money.get(p.slug) || NO_MONEY })),
      counts: Object.fromEntries(Object.keys(TABS).map((key, i) => [key, counts[i]])),
      pagination: paginationMeta(paging, total),
    });
  } catch (error) {
    broken(res, "listRecords", error);
  }
}

/** The whole file of one case, open, closed or removed: progress, documents, donations, bills and closing. */
export async function getRecord(req: RbacRequest, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const patient = await Patient.findOne({ slug }).lean();
    if (!patient) return fail(res, 404, "Patient case not found");
    const accounts = await patientAccounts(slug, holds(req.adminUser, "finance.donation:view"));
    res.json({ success: true, data: { patient: staffCase(req, patient), ...accounts, outcomes: OUTCOMES } });
  } catch (error) {
    broken(res, "getRecord", error);
  }
}

// ─── Changes ─────────────────────────────────────────────────────────────────

const FIELDS = [
  "name", "age", "gender", "disease", "diagnosis", "hospital", "hospitalAddress", "ward", "admissionDate", "condition", "urgent", "image",
  "neededAmount", "raisedAmount", "donorsCount", "costBreakdown", "verificationId", "verifiedBy", "verificationDate", "story",
  "familyBackground", "documents", "updates", "donationHistory", "status",
] as const;

const readCase = (body: any): Record<string, any> =>
  Object.fromEntries(FIELDS.filter((k) => body?.[k] !== undefined).map((k) => [k, body[k]]));

/** Why a case cannot be changed now, or null. */
function lockedBecause(p: IPatient): string | null {
  if (p.archivedAt) return "This case is removed. Bring it back first.";
  if (p.status === "Closed") return "This case is closed. Reopen it to change it.";
  if (p.closing?.status === "requested") return "This case is waiting for approval to close. Take the request back to change it.";
  return null;
}

export async function createPatient(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.body?.slug || "").trim().toLowerCase();
    const data = readCase(req.body);
    if (!slug || !data.name || !data.neededAmount) return fail(res, 400, "Missing required patient fields");
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === "records") return fail(res, 400, "The page address may have only small letters, numbers and hyphens.");
    if (data.status === "Closed") return fail(res, 400, "A new case cannot be closed. Use Close case when the treatment ends.");
    if (await Patient.exists({ slug })) return fail(res, 400, "A patient case with this slug already exists");

    const patient = await Patient.create({
      ...data,
      slug,
      admissionDate: data.admissionDate || today(),
      verificationDate: data.verificationDate || today(),
      costBreakdown: Array.isArray(data.costBreakdown) ? data.costBreakdown : [],
      createdBy: actorName(req),
    });
    await audit(req, "create", slug, { after: { name: patient.name, neededAmount: patient.neededAmount } });
    invalidateCache("patients");
    res.status(201).json({ success: true, message: "Patient case created", patient });
  } catch (error) {
    broken(res, "createPatient", error);
  }
}

export async function updatePatient(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const patient = await Patient.findOne({ slug });
    if (!patient) return fail(res, 404, "Patient case not found");
    const locked = lockedBecause(patient);
    if (locked) return fail(res, 409, locked);
    const changes = readCase(req.body);
    if (changes.status === "Closed") return fail(res, 409, "A case is closed with Close case, after another person approves it.");

    const before: Record<string, unknown> = { name: patient.name, status: patient.status, neededAmount: patient.neededAmount, raisedAmount: patient.raisedAmount, documents: patient.documents?.length || 0 };
    // A file taken off the form is still part of the record.
    if (Array.isArray(changes.documents)) {
      const kept = new Set(changes.documents.map((d: any) => d?.fileUrl).filter(Boolean));
      const gone = (patient.documents || []).filter((d) => d.fileUrl && !kept.has(d.fileUrl));
      for (const { label, type, verified, fileUrl } of gone) {
        patient.removedDocuments!.push({ label, type, verified, fileUrl, public: false, removedAt: new Date(), removedBy: actorName(req) });
      }
    }
    patient.set({ ...changes, updatedBy: actorName(req) });
    await patient.save();
    await audit(req, "edit", slug, {
      before,
      after: { name: patient.name, status: patient.status, neededAmount: patient.neededAmount, raisedAmount: patient.raisedAmount, documents: patient.documents?.length || 0 },
    });
    invalidateCache("patients");
    res.json({ success: true, message: "Patient case updated", patient });
  } catch (error) {
    broken(res, "updatePatient", error);
  }
}

/** Takes a case off the website and out of the lists. Its information, files and accounts stay. */
export async function deletePatient(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const reason = String(req.body?.reason || req.query.reason || "").trim().slice(0, 500);
    const patient = await Patient.findOneAndUpdate(
      { slug, ...NOT_REMOVED },
      { $set: { archivedAt: new Date(), archivedBy: actorName(req), archiveReason: reason || undefined } }
    );
    if (!patient) return fail(res, 404, "Patient case not found");
    await audit(req, "remove", slug, { reason });
    invalidateCache("patients");
    res.json({ success: true, message: "The case is off the website. Its record and documents are kept under Removed." });
  } catch (error) {
    broken(res, "deletePatient", error);
  }
}

export async function restorePatient(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const patient = await Patient.findOneAndUpdate(
      { slug, archivedAt: { $exists: true } },
      { $unset: { archivedAt: 1, archivedBy: 1, archiveReason: 1 } }
    );
    if (!patient) return fail(res, 404, "This case is not among the removed ones");
    await audit(req, "restore", slug);
    invalidateCache("patients");
    res.json({ success: true, message: `The case of ${patient.name} is back` });
  } catch (error) {
    broken(res, "restorePatient", error);
  }
}

// ─── Closing: one person asks, another approves ──────────────────────────────

/** Bills still open would leave the closing report wrong. */
async function openBills(slug: string): Promise<string | null> {
  const money = (await patientMoney([slug])).get(slug) || NO_MONEY;
  if (!money.unpaidBills) return null;
  const bills = money.unpaidBills === 1 ? "1 bill of this patient is" : `${money.unpaidBills} bills of this patient are`;
  return `${bills} not paid yet (Rs. ${money.unpaidRupees.toLocaleString("en-IN")}). Pay or cancel them in Expenses first.`;
}

export async function requestClosing(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const patient = await Patient.findOne({ slug });
    if (!patient) return fail(res, 404, "Patient case not found");
    const locked = lockedBecause(patient);
    if (locked) return fail(res, 409, locked);

    const { outcome, closedOn, publicReport } = req.body || {};
    const summary = String(req.body?.summary || "").trim().slice(0, 4000);
    const balanceNote = String(req.body?.balanceNote || "").trim().slice(0, 1000);
    if (!Object.keys(OUTCOMES).includes(outcome)) return fail(res, 400, "Choose what happened at the end of the case.");
    if (!istDayRange(closedOn, undefined).from || closedOn > today()) return fail(res, 400, "Give the date the case ended, not later than today.");
    if (summary.length < 10) return fail(res, 400, "Write in a few words how the treatment ended.");
    const bills = await openBills(slug);
    if (bills) return fail(res, 409, bills);
    const money = (await patientMoney([slug])).get(slug) || NO_MONEY;
    if (money.balanceRupees !== 0 && !balanceNote) {
      return fail(res, 400, money.balanceRupees > 0 ? "Money is left over. Write what it will be used for." : "More was paid than received. Write where the rest came from.");
    }

    if (patient.closing) patient.pastClosings!.push(patient.closing);
    patient.closing = {
      status: "requested",
      outcome,
      closedOn,
      summary,
      balanceNote: balanceNote || undefined,
      publicReport: publicReport === true,
      requestedBy: actorName(req),
      requestedAt: new Date(),
    };
    await patient.save();
    await audit(req, "close_request", slug, { after: { outcome, closedOn }, reason: summary });
    invalidateCache("patients");
    res.json({ success: true, message: "Sent for approval. Another person has to approve it before the case closes." });
  } catch (error) {
    broken(res, "requestClosing", error);
  }
}

export async function withdrawClosing(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const done = await Patient.updateOne({ slug, "closing.status": "requested" }, { $set: { "closing.status": "withdrawn" } });
    if (!done.modifiedCount) return fail(res, 409, "This case is not waiting for approval.");
    await audit(req, "close_withdraw", slug);
    res.json({ success: true, message: "The request is taken back. The case can be changed again." });
  } catch (error) {
    broken(res, "withdrawClosing", error);
  }
}

export async function reviewClosing(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const { action } = req.body || {};
    const comments = String(req.body?.comments || "").trim().slice(0, 1000);
    if (action !== "approve" && action !== "return") return fail(res, 400, "Action must be approve or return");
    const patient = await Patient.findOne({ slug, "closing.status": "requested", ...NOT_REMOVED }).lean();
    if (!patient) return fail(res, 409, "This case is not waiting for approval.");

    const duties = checkSeparationOfDuties("approve", getActor(req), { createdBy: patient.closing!.requestedBy, id: slug }, req.body?.breakGlassReason);
    if (!duties.allowed) return fail(res, 403, "You asked for this case to be closed, so another person has to approve it.");
    if (action === "return" && !comments) return fail(res, 400, "Write what has to be corrected.");

    const set: Record<string, unknown> = { "closing.reviewedBy": actorName(req), "closing.reviewedAt": new Date() };
    if (comments) set["closing.comments"] = comments;
    if (action === "return") set["closing.status"] = "returned";
    else {
      const bills = await openBills(slug);
      if (bills) return fail(res, 409, bills);
      const { receivedRupees, paidRupees, balanceRupees } = (await patientMoney([slug])).get(slug) || NO_MONEY;
      Object.assign(set, { "closing.status": "approved", "closing.accounts": { receivedRupees, paidRupees, balanceRupees }, status: "Closed", urgent: false });
      // Nothing is still going on, and the last step of the progress line is done.
      const steps = (patient.updates || []).map((u) => (u.status === "current" ? { ...u, status: "done" as const } : u));
      const last = steps.findIndex((u) => u.type === "closed");
      const closed = { type: "closed" as const, title: "Case closed", text: patient.closing!.summary, date: patient.closing!.closedOn, status: "done" as const };
      if (last >= 0) steps[last] = { ...steps[last], ...closed, title: steps[last].title || closed.title };
      else steps.push(closed);
      set.updates = steps;
    }
    // The request as it was read: a second approver, or a changed request, does not go through.
    const done = await Patient.updateOne({ slug, "closing.status": "requested", "closing.requestedAt": patient.closing!.requestedAt }, { $set: set });
    if (!done.modifiedCount) return fail(res, 409, "Somebody else just decided on this case.");
    await audit(req, action === "approve" ? "close_approve" : "close_return", slug, { reason: comments, after: { outcome: patient.closing!.outcome } });
    invalidateCache("patients");
    res.json({ success: true, message: action === "approve" ? `The case of ${patient.name} is closed` : "Sent back for correction" });
  } catch (error) {
    broken(res, "reviewClosing", error);
  }
}

export async function reopenPatient(req: Request, res: Response): Promise<void> {
  try {
    const slug = String(req.params.slug);
    const reason = String(req.body?.reason || "").trim().slice(0, 1000);
    if (!reason) return fail(res, 400, "Write why the case is opened again.");
    const patient = await Patient.findOne({ slug, status: "Closed", ...NOT_REMOVED });
    if (!patient) return fail(res, 409, "Only a closed case can be opened again.");
    if (patient.closing) {
      const { reviewedBy, reviewedAt, ...before } = (patient.closing as any).toObject();
      patient.pastClosings!.push({ ...before, reviewedBy, reviewedAt, status: "reopened", comments: reason, reopenedBy: actorName(req), reopenedAt: new Date() });
      patient.closing = undefined;
    }
    patient.status = "Active";
    patient.updates!.push({ type: "progress", title: "Case opened again", text: "", date: today(), status: "current" });
    await patient.save();
    await audit(req, "reopen", slug, { reason });
    invalidateCache("patients");
    res.json({ success: true, message: `The case of ${patient.name} is open again` });
  } catch (error) {
    broken(res, "reopenPatient", error);
  }
}
