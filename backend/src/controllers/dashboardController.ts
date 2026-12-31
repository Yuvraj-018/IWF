import { Response } from "express";
import { holds, type RbacRequest } from "../middlewares/rbac.js";
import { applicationTypes, type ApplicationKind } from "../services/applicationAccess.js";
import { Member } from "../models/Member.js";
import { Donation } from "../models/Donation.js";
import { Application } from "../models/Application.js";
import { Patient } from "../models/Patient.js";
import { NewsEvent } from "../models/NewsEvent.js";
import { Media } from "../models/Media.js";
import { CareerOpening } from "../models/CareerOpening.js";
import { careerViewFilter } from "./careerController.js";
import { Publication } from "../models/Publication.js";
import { SuccessStory } from "../models/SuccessStory.js";
import { Contact } from "../models/Contact.js";
import { SiteSetting } from "../models/SiteSetting.js";
import { ProgrammeInitiative } from "../models/ProgrammeInitiative.js";
import { ProgrammeUpdate } from "../models/ProgrammeUpdate.js";
import { AuditLog } from "../models/AuditLog.js";
import { Expense } from "../models/Expense.js";

/** The dashboard is open to every staff member, so each figure on it is counted only for those who may see it. */
const SEES = {
  members: ["membership.member:view", "membership.application:view", "community.directory:view"],
  membershipQueue: ["membership.member:view"],
  volunteers: ["membership.application:view", "community.volunteer:view"],
  partners: ["membership.application:view", "community.partner:view"],
  careers: ["membership.application:view", "cms.career_application:view"],
  donations: ["finance.donation:view", "finance.dashboard:view"],
  expenses: ["finance.expense:view"],
  contacts: ["cms.contact:view"],
  news: ["cms.news:view"],
  updates: ["programme.impact:view", "cms.content:review"],
  approvals: ["cms.content:review"],
  patientClosings: ["cms.patient:publish"],
  website: ["cms.dashboard:view", "cms.settings:view"],
};
type Area = keyof typeof SEES;
type Sees = (area: Area) => boolean;
const count = (allowed: boolean, query: () => PromiseLike<number>): PromiseLike<number> => (allowed ? query() : Promise.resolve(0));

/** Items waiting for a staff decision, per queue (what the dashboard's Pending Approvals lists). */
async function countApprovalQueue(sees: Sees) {
  const waiting = { $in: ["Pending", "Under Review"] as Array<"Pending" | "Under Review"> };
  const [membership, volunteers, mentors, partners, sponsors, careers, news, updates, documents, expenses, patients, volunteersOnRecord] = await Promise.all([
    count(sees("membershipQueue"), () => Member.countDocuments({ status: "Pending" })),
    ...(["volunteer", "mentor"] as const).map((type) => count(sees("volunteers"), () => Application.countDocuments({ type, status: waiting }))),
    ...(["partner", "sponsor"] as const).map((type) => count(sees("partners"), () => Application.countDocuments({ type, status: waiting }))),
    count(sees("careers"), () => Application.countDocuments({ type: "career", status: waiting })),
    count(sees("approvals"), () => NewsEvent.countDocuments({ status: "submitted" })),
    count(sees("approvals"), () => ProgrammeUpdate.countDocuments({ status: "submitted" })),
    count(sees("approvals"), () => Publication.countDocuments({ approvalStatus: "pending" })),
    count(sees("expenses"), () => Expense.countDocuments({ status: "submitted" })),
    count(sees("patientClosings"), () => Patient.countDocuments({ "closing.status": "requested", archivedAt: { $exists: false } })),
    count(sees("volunteers"), () => Application.countDocuments({ type: { $in: ["volunteer", "mentor"] }, status: { $ne: "Archived" } })),
  ]);
  const content = news + updates + documents;
  return {
    queue: {
      membership, careers, content, expenses, patients,
      // Counted together on the dashboard; mentors and sponsors also apart, to open the right list.
      volunteers: volunteers + mentors, mentors,
      partners: partners + sponsors, sponsors,
      total: membership + volunteers + mentors + partners + sponsors + careers + content + expenses + patients,
    },
    volunteersOnRecord,
  };
}

/**
 * Everything the CMS overview needs in ONE request.
 *
 * The CMS used to make ~15 parallel requests per dashboard load. On Vercel each concurrent
 * request can start its own function instance, and every instance opens its own MongoDB
 * connections, so one page view showed up as ~90 connections in Atlas. One request means
 * one instance and one small pool.
 */
/** Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD → counts of records created in that window. */
function readPeriod(req: RbacRequest): { from: Date; to: Date } | null {
  const from = new Date(String(req.query.from || ""));
  const to = new Date(String(req.query.to || ""));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return null;
  to.setHours(23, 59, 59, 999);
  return { from, to };
}

async function countCreatedInPeriod(period: { from: Date; to: Date }, sees: Sees, types: ApplicationKind[]) {
  const createdAt = { $gte: period.from, $lte: period.to };
  const [members, donations, applications, volunteers, partners, news, contacts, programmeUpdates] = await Promise.all([
    count(sees("members"), () => Member.countDocuments({ createdAt })),
    count(sees("donations"), () => Donation.countDocuments({ createdAt, paymentStatus: "Success" })),
    count(types.length > 0, () => Application.countDocuments({ createdAt, type: { $in: types } })),
    count(sees("volunteers"), () => Application.countDocuments({ createdAt, type: { $in: ["volunteer", "mentor"] } })),
    count(sees("partners"), () => Application.countDocuments({ createdAt, type: { $in: ["partner", "sponsor"] } })),
    count(sees("news") || sees("website"), () => NewsEvent.countDocuments({ createdAt })),
    count(sees("contacts"), () => Contact.countDocuments({ createdAt })),
    count(sees("updates"), () => ProgrammeUpdate.countDocuments({ createdAt })),
  ]);
  return {
    from: period.from.toISOString(),
    to: period.to.toISOString(),
    members, donations, applications, volunteers, partners, news, contacts, programmeUpdates,
  };
}

export async function getDashboardSummary(req: RbacRequest, res: Response): Promise<void> {
  try {
    const sees: Sees = (area) => SEES[area].some((p) => holds(req.adminUser, p));
    const types = applicationTypes(req.adminUser, "view");
    const website = sees("website");
    const periodRange = readPeriod(req);
    // Runs alongside the totals below, not after them.
    const periodPromise = periodRange ? countCreatedInPeriod(periodRange, sees, types) : Promise.resolve(null);
    const queuePromise = countApprovalQueue(sees);
    const [
      totalMembers,
      totalDonations,
      totalApplications,
      totalPatients,
      totalNews,
      totalMedia,
      totalCareers,
      totalPublications,
      totalStories,
      totalContacts,
      pendingMembership,
      pendingVolunteers,
      pendingPartners,
      pendingApplications,
      recentNews,
      upcomingEvents,
      settingDocs,
    ] = await Promise.all([
      count(sees("members"), () => Member.countDocuments({})),
      count(sees("donations"), () => Donation.countDocuments({})),
      count(types.length > 0, () => Application.countDocuments({ type: { $in: types } })),
      count(website || holds(req.adminUser, "cms.patient:view"), () => Patient.countDocuments({ status: "Active", archivedAt: { $exists: false } })),
      count(website, () => NewsEvent.countDocuments({})),
      count(website, () => Media.countDocuments({})),
      count(website, () => CareerOpening.countDocuments(careerViewFilter("active"))),
      count(website, () => Publication.countDocuments({})),
      count(website, () => SuccessStory.countDocuments({})),
      count(sees("contacts"), () => Contact.countDocuments({})),
      count(sees("membershipQueue"), () => Member.countDocuments({ status: "Pending" })),
      count(sees("volunteers"), () => Application.countDocuments({ type: "volunteer", status: { $ne: "Archived" } })),
      count(sees("partners"), () => Application.countDocuments({ type: { $in: ["partner", "sponsor"] }, status: { $ne: "Archived" } })),
      count(types.length > 0, () => Application.countDocuments({ type: { $in: types }, status: "Pending" })),
      sees("news") ? NewsEvent.find({}).sort({ createdAt: -1 }).limit(5).lean() : [],
      NewsEvent.find({ published: true, isUpcoming: true }).sort({ createdAt: -1 }).limit(4).lean(),
      website ? SiteSetting.find({}).lean() : [],
    ]);
    const period = await periodPromise;
    const { queue: approvalQueue, volunteersOnRecord } = await queuePromise;

    const settings: Record<string, unknown> = {};
    for (const s of settingDocs as any[]) settings[s.key] = s.data;

    res.json({
      success: true,
      data: {
        totalMembers,
        totalDonations,
        totalApplications,
        totalPatients,
        totalNews,
        totalMedia,
        totalCareers,
        totalPublications,
        totalStories,
        totalContacts,
        upcomingEvents,
        recentNews,
        settings,
        pendingMembership,
        pendingVolunteers,
        pendingApplications: pendingApplications + pendingMembership,
        pendingPartners,
        approvalQueue,
        volunteersOnRecord,
        period,
      },
    });
  } catch (error) {
    console.error("getDashboardSummary error:", error);
    res.status(500).json({ success: false, message: "Failed to load dashboard summary." });
  }
}

// ─── Website & CMS dashboard ────────────────────────────────────────────────

const CMS_SUMMARY_TTL_MS = 60_000;
let cmsSummaryCache: { at: number; data: unknown } | null = null;

function countMap(rows: Array<{ _id: unknown; count: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[String(r._id ?? "unknown")] = r.count;
  return out;
}

/**
 * Figures for the Website & CMS dashboard, all from the database (spec 2.1).
 * One grouped query per collection, cached for a minute per instance.
 */
export async function getCmsSummary(_req: RbacRequest, res: Response): Promise<void> {
  try {
    if (cmsSummaryCache && Date.now() - cmsSummaryCache.at < CMS_SUMMARY_TTL_MS) {
      res.json({ success: true, data: cmsSummaryCache.data, cached: true });
      return;
    }
    const now = new Date();
    const [newsRows, contactRows, mediaRows, docRows, programmeRows, pendingUpdates, announcementDoc, activity] =
      await Promise.all([
        NewsEvent.aggregate([
          {
            $group: {
              _id: {
                $switch: {
                  branches: [
                    { case: { $and: [{ $eq: ["$published", true] }, { $gt: ["$publishAt", now] }] }, then: "scheduled" },
                    { case: { $eq: ["$published", true] }, then: "published" },
                  ],
                  default: { $ifNull: ["$status", "draft"] },
                },
              },
              count: { $sum: 1 },
            },
          },
        ]),
        Contact.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        Media.aggregate([{ $group: { _id: "$mediaType", count: { $sum: 1 }, bytes: { $sum: { $ifNull: ["$bytes", 0] } } } }]),
        Publication.aggregate([
          {
            $group: {
              _id: { $concat: [{ $ifNull: ["$approvalStatus", "approved"] }, ":", { $ifNull: ["$visibility", "public"] }] },
              count: { $sum: 1 },
            },
          },
        ]),
        ProgrammeInitiative.aggregate([{ $group: { _id: { $ifNull: ["$publicationStatus", "draft"] }, count: { $sum: 1 } } }]),
        ProgrammeUpdate.countDocuments({ status: "submitted" }),
        SiteSetting.findOne({ key: "announcements" }).select("data updatedAt").lean(),
        AuditLog.find({ action: { $regex: /^(cms\.|programme\.)/ } })
          .sort({ createdAt: -1 })
          .limit(8)
          .select("actorName action resourceType createdAt")
          .lean(),
      ]);

    const news = countMap(newsRows);
    const contacts = countMap(contactRows);
    const docs = countMap(docRows);
    const programmes = countMap(programmeRows);
    const media: Record<string, number> = {};
    let mediaBytes = 0;
    for (const r of mediaRows as Array<{ _id: string; count: number; bytes: number }>) {
      media[r._id || "photo"] = r.count;
      mediaBytes += r.bytes || 0;
    }
    const announcementItems: any[] = Array.isArray((announcementDoc as any)?.data?.items) ? (announcementDoc as any).data.items : [];
    const activeAnnouncements = announcementItems.filter(
      (a) => a?.active && (!a.startsAt || new Date(a.startsAt) <= now) && (!a.endsAt || new Date(a.endsAt) >= now)
    ).length;
    const sum = (m: Record<string, number>, keys: string[]) => keys.reduce((t, k) => t + (m[k] || 0), 0);

    const data = {
      content: {
        published: news.published || 0,
        drafts: sum(news, ["draft", "changes_requested", "rejected"]),
        underReview: sum(news, ["submitted", "approved"]),
        scheduled: news.scheduled || 0,
        archived: news.archived || 0,
      },
      published: {
        news: news.published || 0,
        announcements: activeAnnouncements,
        programmes: programmes.published || 0,
        documents: docs["approved:public"] || 0,
      },
      pendingApprovals: {
        content: news.submitted || 0,
        awaitingPublish: news.approved || 0,
        programmeUpdates: pendingUpdates,
        documents: sum(docs, ["pending:public", "pending:private"]),
      },
      media: {
        images: media.photo || 0,
        videos: media.video || 0,
        documents: media.document || 0,
        storageBytes: mediaBytes,
      },
      enquiries: {
        total: Object.values(contacts).reduce((t, n) => t + n, 0),
        unread: contacts.Unread || 0,
        pending: sum(contacts, ["Read", "Assigned", "In Progress"]),
        resolved: sum(contacts, ["Responded", "Resolved", "Closed"]),
      },
      activity: (activity as any[]).map((a) => ({
        action: a.action,
        resourceType: a.resourceType,
        by: a.actorName,
        at: a.createdAt,
      })),
      generatedAt: now,
    };
    cmsSummaryCache = { at: Date.now(), data };
    res.json({ success: true, data });
  } catch (error) {
    console.error("getCmsSummary error:", error);
    res.status(500).json({ success: false, message: "Failed to load CMS summary." });
  }
}
