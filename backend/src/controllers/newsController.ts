import { validationMessage } from "../utils/validationMessage.js";
import { Request, Response } from "express";
import { escapeRegex } from "../utils/escapeRegex.js";
import { NewsEvent, ContentStatus } from "../models/NewsEvent.js";
import { ContentVersion, recordContentVersion } from "../models/ContentVersion.js";
import { invalidateCache } from "../middlewares/cache.js";
import { RbacRequest } from "../middlewares/rbac.js";
import { getActor, logAudit } from "../services/auditService.js";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Visible on the public site: published, and its scheduled time (if any) has passed. */
function liveFilter(): Record<string, unknown> {
  return {
    published: true,
    $or: [{ publishAt: { $exists: false } }, { publishAt: null }, { publishAt: { $lte: new Date() } }],
  };
}

function can(req: Request, ...perms: string[]): boolean {
  const user = (req as RbacRequest).adminUser;
  if (!user) return false;
  if (user.roles.includes("super_admin") || user.permissionsSet.has("*")) return true;
  return perms.some((p) => user.permissionsSet.has(p));
}

const canPublish = (req: Request) => can(req, "cms.news:publish", "cms.content:approve");
const canReview = (req: Request) => can(req, "cms.content:review", "cms.content:approve", "cms.news:publish");

function who(req: Request): string {
  const actor = getActor(req);
  return actor.email || actor.name || "staff";
}

/** Status shown in the CMS; legacy rows without a status follow `published`. */
function effectiveStatus(item: { status?: string; published?: boolean; publishAt?: Date | null }): ContentStatus {
  if (item.published) {
    return item.publishAt && new Date(item.publishAt).getTime() > Date.now() ? "scheduled" : "published";
  }
  return (item.status as ContentStatus) || "draft";
}

/** Fields an editor may set. Workflow fields only change through the workflow endpoint. */
const EDITABLE_FIELDS = [
  "title", "category", "date", "day", "month", "excerpt", "fullStory", "image", "pdfUrl", "featured",
  "location", "isUpcoming", "impactMetrics", "readTime", "author", "tags", "seoTitle", "metaDescription",
  "relatedSector", "slug", "startTime", "endTime", "organiser", "registrationUrl", "eventStatus",
];

function pickEditable(body: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of EDITABLE_FIELDS) if (body[key] !== undefined) out[key] = body[key];
  if (typeof out.slug === "string") out.slug = slugify(out.slug);
  if (typeof out.tags === "string") out.tags = out.tags.split(",").map((t: string) => t.trim()).filter(Boolean);
  if (out.eventStatus !== undefined && !["Upcoming", "Ongoing", "Completed", "Cancelled"].includes(out.eventStatus)) delete out.eventStatus;
  if (out.eventStatus === "Upcoming") out.isUpcoming = true;
  else if (out.eventStatus) out.isUpcoming = false;
  if (typeof out.registrationUrl === "string" && out.registrationUrl && !/^(https?:\/\/|\/)/i.test(out.registrationUrl)) delete out.registrationUrl;
  return out;
}

/** Left out of what website visitors receive. */
const STAFF_FIELDS = "-createdBy -updatedBy -publishedBy -reviewNote";

export async function listNewsEvents(req: Request, res: Response) {
  try {
    const { category, search, featured, isUpcoming, limit = 50, page = 1, all, status } = req.query;

    // Drafts are visible to verified staff only (optionalAuthenticate), never via ?all=true alone.
    const isAdmin = Boolean((req as any).adminUser);
    const showAll = isAdmin && all !== "false";
    const query: Record<string, any> = showAll ? {} : liveFilter();

    if (showAll && typeof status === "string" && status && status !== "all") {
      if (status === "published") Object.assign(query, liveFilter());
      else if (status === "scheduled") Object.assign(query, { published: true, publishAt: { $gt: new Date() } });
      else if (status === "draft") query.$and = [{ published: { $ne: true } }, { $or: [{ status: "draft" }, { status: { $exists: false } }] }];
      else Object.assign(query, { published: { $ne: true }, status });
    }

    if (category && category !== "All") {
      query.category = category;
    }

    if (featured !== undefined) {
      query.featured = featured === "true";
    }

    if (isUpcoming !== undefined) {
      query.isUpcoming = isUpcoming === "true";
    }

    if (search && typeof search === "string" && search.trim()) {
      const s = escapeRegex(search.trim());
      const searchOr = [
        { title: { $regex: s, $options: "i" } },
        { excerpt: { $regex: s, $options: "i" } },
        { category: { $regex: s, $options: "i" } },
        { location: { $regex: s, $options: "i" } },
      ];
      query.$and = [...(query.$and || []), { $or: searchOr }];
    }

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [items, total, allCategoryCounts, upcomingEvents] = await Promise.all([
      NewsEvent.find(query).select(showAll ? "" : STAFF_FIELDS).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
      NewsEvent.countDocuments(query),
      NewsEvent.aggregate([
        { $match: liveFilter() },
        { $group: { _id: "$category", count: { $sum: 1 } } },
      ]),
      NewsEvent.find({ ...liveFilter(), isUpcoming: true, eventStatus: { $ne: "Cancelled" } })
        .sort({ createdAt: -1 })
        .limit(4)
        .select("slug title month day date location startTime endTime registrationUrl eventStatus excerpt")
        .lean(),
    ]);

    const categoryMap: Record<string, number> = { All: 0 };
    let totalAll = 0;
    allCategoryCounts.forEach((c) => {
      categoryMap[c._id] = c.count;
      totalAll += c.count;
    });
    categoryMap["All"] = totalAll;

    res.json({
      success: true,
      count: items.length,
      total,
      data: showAll ? items.map((i) => ({ ...i, status: effectiveStatus(i) })) : items,
      pagination: { total, page: pageNum, limit: limitNum, pages: Math.max(1, Math.ceil(total / limitNum)) },
      categories: [
        "All",
        "News & Updates",
        "Events",
        "Press Releases",
        "Community Activities",
        "Programs",
        "Campaigns",
      ],
      categoryCounts: Object.entries(categoryMap).map(([name, count]) => ({ name, count })),
      upcomingEvents,
    });
  } catch (err: any) {
    console.error("listNewsEvents error:", err);
    res.status(500).json({ success: false, message: "Error fetching news & events" });
  }
}

export async function getNewsEventBySlug(req: Request, res: Response) {
  try {
    const slugStr = String(req.params.slug || "");
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(slugStr);

    // Public route: only live items. Unpublished drafts must not leak through a guessed slug.
    const item = await NewsEvent.findOne({
      $and: [{ $or: [{ slug: slugStr }, ...(isMongoId ? [{ _id: slugStr }] : [])] }, liveFilter()],
    })
      .select(STAFF_FIELDS)
      .lean();

    if (!item) {
      return res.status(404).json({ success: false, message: "News/Event not found" });
    }

    res.json({ success: true, data: item });
  } catch (err: any) {
    console.error("getNewsEventBySlug error:", err);
    res.status(500).json({ success: false, message: "Error fetching news item" });
  }
}

export async function createNewsEvent(req: Request, res: Response) {
  try {
    const body = req.body || {};
    if (!body.title || !body.excerpt) {
      return res.status(400).json({ success: false, message: "Title and excerpt are required" });
    }

    const slug = body.slug ? slugify(body.slug) : slugify(body.title);
    const existing = await NewsEvent.exists({ slug });
    const finalSlug = existing ? `${slug}-${Date.now().toString().slice(-4)}` : slug;

    // Approvers may publish straight away; everyone else starts a draft for review.
    const publishNow = Boolean(body.published) && canPublish(req);
    const actor = who(req);
    const fields = pickEditable(body);
    const created = await NewsEvent.create({
      ...fields,
      slug: finalSlug,
      day: body.day || (body.date ? String(body.date).split(" ")[0] : "01"),
      month: body.month || (body.date ? String(body.date).split(" ").slice(1).join(" ") : ""),
      published: publishNow,
      status: publishNow ? "published" : "draft",
      publishedAt: publishNow ? new Date() : undefined,
      publishedBy: publishNow ? actor : undefined,
      createdBy: actor,
      updatedBy: actor,
    });

    await logAudit({
      req,
      action: publishNow ? "cms.news:publish" : "cms.news:create",
      resourceType: "news",
      resourceId: created.id,
      after: { title: created.title, status: created.status },
    });

    invalidateCache("news");
    res.status(201).json({
      success: true,
      message: publishNow ? "Article published" : "Draft saved. Submit it for review when ready.",
      data: created,
    });
  } catch (err: any) {
    const invalid = validationMessage(err);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("createNewsEvent error:", err);
    res.status(500).json({ success: false, message: "Error creating news event" });
  }
}

export async function updateNewsEvent(req: Request, res: Response) {
  try {
    const item = await NewsEvent.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: "News event not found" });
    }

    const live = Boolean(item.published);
    if (live && !canPublish(req)) {
      return res.status(403).json({
        success: false,
        message: "This article is live. Only a content approver can change published content.",
      });
    }
    if (item.status === "submitted" && !canReview(req)) {
      return res.status(409).json({ success: false, message: "This article is awaiting review and cannot be edited right now." });
    }

    const fields = pickEditable(req.body || {});
    if (fields.slug && fields.slug !== item.slug && (await NewsEvent.exists({ slug: fields.slug, _id: { $ne: item._id } }))) {
      return res.status(409).json({ success: false, message: "Another article already uses this URL slug." });
    }

    const before = item.toObject();
    item.set({ ...fields, updatedBy: who(req), version: (item.version || 1) + 1 });
    // Editing content that was sent back puts it back in draft.
    if (!live && (item.status === "changes_requested" || item.status === "rejected")) item.status = "draft";
    await item.save();

    if (live) {
      await recordContentVersion({
        contentType: "news",
        contentId: item._id,
        version: before.version || 1,
        action: "edit_live",
        status: "published",
        snapshot: before as any,
        by: who(req),
      });
      await logAudit({
        req,
        action: "cms.news:edit",
        resourceType: "news",
        resourceId: item.id,
        before: { title: before.title, version: before.version || 1 },
        after: { title: item.title, version: item.version },
      });
    }

    invalidateCache("news");
    res.json({ success: true, message: "News event updated successfully", data: item });
  } catch (err: any) {
    const invalid = validationMessage(err);
    if (invalid) {
      res.status(400).json({ success: false, message: invalid });
      return;
    }
    console.error("updateNewsEvent error:", err);
    res.status(500).json({ success: false, message: "Error updating news event" });
  }
}

type WorkflowAction = "submit" | "request_changes" | "reject" | "approve" | "publish" | "unpublish" | "archive" | "restore";

/**
 * Editorial workflow (POST /news/:id/workflow): Draft → Submitted → Approved → Scheduled / Published.
 * Body: { action, note?, publishAt? }
 */
export async function newsWorkflow(req: Request, res: Response) {
  try {
    const action = String(req.body?.action || "") as WorkflowAction;
    const note = req.body?.note ? String(req.body.note).slice(0, 2000) : undefined;
    const item = await NewsEvent.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "News event not found" });

    const current = effectiveStatus(item);
    const deny = (message: string, code = 409) => res.status(code).json({ success: false, message });
    const actor = who(req);
    const before = item.toObject();

    switch (action) {
      case "submit":
        if (!can(req, "cms.news:edit", "cms.news:create")) return deny("You do not have permission to submit content.", 403);
        if (!["draft", "changes_requested", "rejected"].includes(current)) return deny(`Cannot submit an item that is ${current}.`);
        item.status = "submitted";
        break;
      case "request_changes":
      case "reject":
        if (!canReview(req)) return deny("You do not have permission to review content.", 403);
        if (current !== "submitted") return deny("Only submitted items can be reviewed.");
        if (!note) return deny("Add a note explaining what needs to change.", 400);
        item.status = action === "reject" ? "rejected" : "changes_requested";
        break;
      case "approve":
        if (!canPublish(req)) return deny("You do not have permission to approve content.", 403);
        if (current !== "submitted") return deny("Only submitted items can be approved.");
        item.status = "approved";
        break;
      case "publish": {
        if (!canPublish(req)) return deny("You do not have permission to publish content.", 403);
        if (["published", "scheduled"].includes(current)) return deny("This item is already live or scheduled.");
        if (current === "archived") return deny("Restore the item before publishing it.");
        if (!item.title || !item.excerpt || !item.image) return deny("Title, summary and featured image are required before publishing.", 400);
        const at = req.body?.publishAt ? new Date(req.body.publishAt) : null;
        if (at && Number.isNaN(at.getTime())) return deny("Invalid publication time.", 400);
        const scheduled = Boolean(at && at.getTime() > Date.now());
        item.published = true;
        item.status = scheduled ? "scheduled" : "published";
        item.publishAt = scheduled ? at! : undefined;
        item.publishedAt = scheduled ? at! : new Date();
        item.publishedBy = actor;
        break;
      }
      case "unpublish":
        if (!canPublish(req)) return deny("You do not have permission to unpublish content.", 403);
        if (!item.published) return deny("This item is not live.");
        item.published = false;
        item.status = "draft";
        item.publishAt = undefined;
        break;
      case "archive":
        if (!canPublish(req)) return deny("You do not have permission to archive content.", 403);
        item.published = false;
        item.status = "archived";
        item.publishAt = undefined;
        break;
      case "restore":
        if (!can(req, "cms.news:edit")) return deny("You do not have permission to restore content.", 403);
        if (current !== "archived") return deny("Only archived items can be restored.");
        item.status = "draft";
        break;
      default:
        return deny("Unknown workflow action.", 400);
    }

    item.reviewNote = ["request_changes", "reject", "approve"].includes(action) ? note : item.reviewNote;
    item.updatedBy = actor;
    await item.save();

    if (["publish", "unpublish", "archive"].includes(action)) {
      await recordContentVersion({
        contentType: "news",
        contentId: item._id,
        version: before.version || 1,
        action,
        status: current,
        snapshot: before as any,
        by: actor,
      });
    }
    await logAudit({
      req,
      action: `cms.news:${action}`,
      resourceType: "news",
      resourceId: item.id,
      before: { status: current },
      after: { status: effectiveStatus(item), publishAt: item.publishAt },
      reason: note,
    });

    invalidateCache("news");
    res.json({ success: true, message: `Status: ${effectiveStatus(item).replace("_", " ")}`, data: { ...item.toObject(), status: effectiveStatus(item) } });
  } catch (err: any) {
    if (err?.name === "ValidationError") {
      const missing = Object.values(err.errors || {}).map((e: any) => e.message).join(" ");
      return res.status(400).json({ success: false, message: `Please complete the article first. ${missing}` });
    }
    console.error("newsWorkflow error:", err);
    res.status(500).json({ success: false, message: "Workflow action failed" });
  }
}

/** Revision history for one article (GET /news/:id/versions). */
export async function listNewsVersions(req: Request, res: Response) {
  try {
    const data = await ContentVersion.find({ contentType: "news", contentId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(20)
      .select("version action status by createdAt snapshot.title snapshot.excerpt")
      .lean();
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("listNewsVersions error:", err);
    res.status(500).json({ success: false, message: "Failed to load version history" });
  }
}

export async function deleteNewsEvent(req: Request, res: Response) {
  try {
    const item = await NewsEvent.findById(req.params.id).select("published title");
    if (!item) {
      return res.status(404).json({ success: false, message: "News event not found" });
    }
    if (item.published) {
      return res.status(409).json({ success: false, message: "Unpublish or archive this article before deleting it." });
    }
    await item.deleteOne();
    await logAudit({ req, action: "cms.news:delete", resourceType: "news", resourceId: item.id, before: { title: item.title } });

    invalidateCache("news");
    res.json({ success: true, message: "News event deleted successfully" });
  } catch (err: any) {
    console.error("deleteNewsEvent error:", err);
    res.status(500).json({ success: false, message: "Error deleting news event" });
  }
}
