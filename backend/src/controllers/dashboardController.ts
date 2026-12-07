import { Response } from "express";
import { RbacRequest } from "../middlewares/rbac.js";
import { Member } from "../models/Member.js";
import { Donation } from "../models/Donation.js";
import { Application } from "../models/Application.js";
import { Patient } from "../models/Patient.js";
import { NewsEvent } from "../models/NewsEvent.js";
import { Media } from "../models/Media.js";
import { CareerOpening } from "../models/CareerOpening.js";
import { Publication } from "../models/Publication.js";
import { SuccessStory } from "../models/SuccessStory.js";
import { Contact } from "../models/Contact.js";
import { SiteSetting } from "../models/SiteSetting.js";

/**
 * Everything the CMS overview needs in ONE request.
 *
 * The CMS used to make ~15 parallel requests per dashboard load. On Vercel each concurrent
 * request can start its own function instance, and every instance opens its own MongoDB
 * connections, so one page view showed up as ~90 connections in Atlas. One request means
 * one instance and one small pool.
 */
export async function getDashboardSummary(_req: RbacRequest, res: Response): Promise<void> {
  try {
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
      recentNews,
      upcomingEvents,
      settingDocs,
    ] = await Promise.all([
      Member.countDocuments({}),
      Donation.countDocuments({}),
      Application.countDocuments({}),
      Patient.countDocuments({ status: "Active" }),
      NewsEvent.countDocuments({}),
      Media.countDocuments({}),
      CareerOpening.countDocuments({}),
      Publication.countDocuments({}),
      SuccessStory.countDocuments({}),
      Contact.countDocuments({}),
      Member.countDocuments({ status: "Pending" }),
      Application.countDocuments({ type: "volunteer", status: { $ne: "Archived" } }),
      Application.countDocuments({ type: { $in: ["partner", "sponsor"] }, status: { $ne: "Archived" } }),
      NewsEvent.find({}).sort({ createdAt: -1 }).limit(5).lean(),
      NewsEvent.find({ published: true, isUpcoming: true }).sort({ createdAt: -1 }).limit(4).lean(),
      SiteSetting.find({}).lean(),
    ]);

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
        pendingPartners,
      },
    });
  } catch (error) {
    console.error("getDashboardSummary error:", error);
    res.status(500).json({ success: false, message: "Failed to load dashboard summary." });
  }
}
