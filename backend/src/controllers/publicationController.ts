import { validationMessage } from "../utils/validationMessage.js";
import { Request, Response } from "express";
import { Publication, PUBLICATION_TYPES } from "../models/Publication.js";
import { recordContentVersion } from "../models/ContentVersion.js";
import { invalidateCache } from "../middlewares/cache.js";
import { RbacRequest } from "../middlewares/rbac.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { getActor, logAudit } from "../services/auditService.js";

function can(req: Request, perm: string): boolean {
  const user = (req as RbacRequest).adminUser;
  if (!user) return false;
  return user.roles.includes("super_admin") || user.permissionsSet.has("*") || user.permissionsSet.has(perm);
}

function who(req: Request): string {
  const actor = getActor(req);
  return actor.email || actor.name || "staff";
}

/** What the public website may see: approved, public documents only. */
const PUBLIC_FILTER = { visibility: { $ne: "private" }, approvalStatus: { $ne: "pending" } };

function readFields(body: Record<string, any>): { fields: Record<string, unknown>; error?: string } {
  const fields: Record<string, unknown> = {};
  const text = (key: string, max = 500) => {
    if (body[key] !== undefined) fields[key] = String(body[key] ?? "").trim().slice(0, max);
  };
  text("title", 250);
  text("authors", 250);
  text("date", 60);
  text("summary", 4000);
  text("coverUrl", 1000);
  text("downloadUrl", 1000);
  text("fileSize", 40);
  text("pages", 40);
  text("docVersion", 20);
  if (body.type !== undefined) {
    if (!(PUBLICATION_TYPES as readonly string[]).includes(body.type)) return { fields, error: "Unknown document category." };
    fields.type = body.type;
  }
  if (body.fy !== undefined) {
    if (body.fy && !/^\d{4}-\d{2}$/.test(String(body.fy))) return { fields, error: "Financial year must look like 2024-25." };
    fields.fy = body.fy || undefined;
  }
  if (body.visibility !== undefined) {
    if (!["public", "private"].includes(body.visibility)) return { fields, error: "Visibility must be public or private." };
    fields.visibility = body.visibility;
  }
  if (body.reviewDate !== undefined) fields.reviewDate = body.reviewDate ? new Date(body.reviewDate) : undefined;
  if (body.featured !== undefined) fields.featured = Boolean(body.featured);
  if (body.order !== undefined) fields.order = Number(body.order) || 0;
  return { fields };
}

export async function listPublications(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 9));
    const skip = (page - 1) * limit;

    // Staff (optionalAuthenticate) asking for all=true also see private and pending documents.
    const staffView = Boolean((req as RbacRequest).adminUser) && req.query.all === "true";
    const filter: any = staffView ? {} : { ...PUBLIC_FILTER };
    if (req.query.type && req.query.type !== "All Publications" && req.query.type !== "All") {
      filter.type = req.query.type;
    }
    if (staffView && req.query.approvalStatus) filter.approvalStatus = String(req.query.approvalStatus);

    if (req.query.search) {
      const q = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { summary: { $regex: q, $options: "i" } },
        { authors: { $regex: q, $options: "i" } },
        { type: { $regex: q, $options: "i" } },
      ];
    }

    const [publications, total] = await Promise.all([
      Publication.find(filter).sort({ order: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Publication.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: publications,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    console.error("listPublications error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function getPublicationById(req: Request, res: Response): Promise<void> {
  try {
    const staff = Boolean((req as RbacRequest).adminUser);
    if (!/^[0-9a-fA-F]{24}$/.test(String(req.params.id))) {
      res.status(404).json({ success: false, message: "Publication not found" });
      return;
    }
    const filter: Record<string, unknown> = { _id: String(req.params.id), ...(staff ? {} : PUBLIC_FILTER) };
    const publication = await Publication.findOne(filter).lean();

    if (!publication) {
      res.status(404).json({ success: false, message: "Publication not found" });
      return;
    }

    res.json({ success: true, data: publication });
  } catch (error) {
    console.error("getPublicationById error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function createPublication(req: Request, res: Response): Promise<void> {
  try {
    const { fields, error } = readFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }
    if (!fields.title || !fields.downloadUrl) {
      res.status(400).json({ success: false, message: "Title and download/document URL are required" });
      return;
    }

    // Uploads by someone who can publish go live; others wait for approval.
    const approver = can(req, "cms.publication:publish");
    const actor = who(req);
    const newPub = await Publication.create({
      type: "Research Papers",
      authors: "Islah Welfare Foundation Research Team",
      date: new Date().toLocaleString("en-US", { month: "long", year: "numeric" }),
      summary: "",
      ...fields,
      approvalStatus: approver ? "approved" : "pending",
      approvedBy: approver ? actor : undefined,
      approvedAt: approver ? new Date() : undefined,
      createdBy: actor,
    });

    await logAudit({
      req,
      action: "cms.publication:create",
      resourceType: "publication",
      resourceId: newPub.id,
      after: { title: newPub.title, type: newPub.type, visibility: newPub.visibility, approvalStatus: newPub.approvalStatus },
    });
    invalidateCache("publications");

    res.status(201).json({
      success: true,
      message: approver ? "Document published" : "Document saved and sent for approval",
      data: newPub,
    });
  } catch (error: any) {
    const invalid = validationMessage(error);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("createPublication error:", error);
    res.status(500).json({ success: false, message: "Failed to create publication" });
  }
}

export async function updatePublication(req: Request, res: Response): Promise<void> {
  try {
    const pub = await Publication.findById(req.params.id);
    if (!pub) {
      res.status(404).json({ success: false, message: "Publication not found" });
      return;
    }
    const approver = can(req, "cms.publication:publish");
    const isLive = pub.approvalStatus === "approved" && pub.visibility !== "private";
    if (isLive && !approver) {
      res.status(403).json({ success: false, message: "This document is public. Only an approver can change it." });
      return;
    }
    const { fields, error } = readFields(req.body || {});
    if (error) {
      res.status(400).json({ success: false, message: error });
      return;
    }

    const before = pub.toObject();
    pub.set(fields);
    await pub.save();

    // Keep a record of earlier versions of public documents (file swaps, version bumps).
    if (isLive && (before.downloadUrl !== pub.downloadUrl || before.docVersion !== pub.docVersion || before.visibility !== pub.visibility)) {
      await recordContentVersion({
        contentType: "publication",
        contentId: pub._id,
        version: Number.parseFloat(before.docVersion || "1") || 1,
        action: "replace",
        status: before.approvalStatus,
        snapshot: before as any,
        by: who(req),
      });
    }
    await logAudit({
      req,
      action: "cms.publication:edit",
      resourceType: "publication",
      resourceId: pub.id,
      before: { docVersion: before.docVersion, visibility: before.visibility, downloadUrl: before.downloadUrl },
      after: { docVersion: pub.docVersion, visibility: pub.visibility, downloadUrl: pub.downloadUrl },
    });

    invalidateCache("publications");
    res.json({ success: true, message: "Publication updated successfully", data: pub });
  } catch (error: any) {
    const invalid = validationMessage(error);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("updatePublication error:", error);
    res.status(500).json({ success: false, message: "Failed to update publication" });
  }
}

/** Approve a pending document, or withdraw approval (POST /publications/:id/approval { approve }). */
export async function setPublicationApproval(req: Request, res: Response): Promise<void> {
  try {
    const approve = req.body?.approve !== false;
    const actor = who(req);
    const pub = await Publication.findByIdAndUpdate(
      req.params.id,
      approve
        ? { $set: { approvalStatus: "approved", approvedBy: actor, approvedAt: new Date() } }
        : { $set: { approvalStatus: "pending" }, $unset: { approvedBy: "", approvedAt: "" } },
      { new: true }
    );
    if (!pub) {
      res.status(404).json({ success: false, message: "Publication not found" });
      return;
    }
    await logAudit({
      req,
      action: approve ? "cms.publication:publish" : "cms.publication:unpublish",
      resourceType: "publication",
      resourceId: pub.id,
      after: { approvalStatus: pub.approvalStatus },
    });
    invalidateCache("publications");
    res.json({ success: true, message: approve ? "Document approved" : "Document withdrawn from the website", data: pub });
  } catch (error) {
    console.error("setPublicationApproval error:", error);
    res.status(500).json({ success: false, message: "Failed to update approval" });
  }
}

export async function deletePublication(req: Request, res: Response): Promise<void> {
  try {
    const deleted = await Publication.findByIdAndDelete(req.params.id);

    if (!deleted) {
      res.status(404).json({ success: false, message: "Publication not found" });
      return;
    }

    await logAudit({ req, action: "cms.publication:delete", resourceType: "publication", resourceId: deleted.id, before: { title: deleted.title } });
    invalidateCache("publications");
    res.json({ success: true, message: "Publication deleted successfully" });
  } catch (error) {
    console.error("deletePublication error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
