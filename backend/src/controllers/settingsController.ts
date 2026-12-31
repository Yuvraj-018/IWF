import { followChanges, updateLinkedSettings } from "../services/linkedSettings.js";
import { EARLIER_ADDRESS, ORG_DEFAULTS, clearOrgProfileCache, withCertificateDetails } from "../services/orgProfile.js";
import { Request, Response } from "express";
import { SiteSetting } from "../models/SiteSetting.js";
import { invalidateCache } from "../middlewares/cache.js";
import { logAudit } from "../services/auditService.js";
import { isCopiedCard } from "../services/communityDirectoryService.js";
import { NewsEvent } from "../models/NewsEvent.js";
import { Media } from "../models/Media.js";
import { Publication } from "../models/Publication.js";
import { SuccessStory } from "../models/SuccessStory.js";
import { REAL_VIDEO } from "./mediaController.js";
import { ProgrammeInitiative } from "../models/ProgrammeInitiative.js";

/** Settings only staff may read: where the forms' alerts go. */
const STAFF_ONLY = ["alert_emails"];
const ALERT_FORMS = ["donation", "volunteer", "mentor", "partner", "sponsor", "career", "general"];
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i;

/**
 * Website counters the database already knows (news published, photos, videos, stories...).
 * Sent with the settings the website loads anyway, so these numbers are never typed in by hand.
 * Counted at most once every 5 minutes per server instance.
 */
const LIVE_COUNTS_TTL_MS = 5 * 60 * 1000;
let liveCountsCache: { at: number; data: Record<string, number> } | null = null;

export async function getLiveCounts(): Promise<Record<string, number>> {
  if (liveCountsCache && Date.now() - liveCountsCache.at < LIVE_COUNTS_TTL_MS) return liveCountsCache.data;
  const [news, events, photos, videos, publications, stories, activeProgrammes] = await Promise.all([
    NewsEvent.countDocuments({ published: true }),
    NewsEvent.countDocuments({ published: true, category: "Events" }),
    Media.countDocuments({ mediaType: "photo" }),
    Media.countDocuments(REAL_VIDEO),
    // Same rule as the public publications list: hidden only when private or still pending.
    Publication.countDocuments({ visibility: { $ne: "private" }, approvalStatus: { $ne: "pending" } }),
    SuccessStory.countDocuments({}),
    ProgrammeInitiative.countDocuments({ status: "Active", publicationStatus: "published" }),
  ]);
  const data = { news, events, photos, videos, publications, stories, activeProgrammes };
  liveCountsCache = { at: Date.now(), data };
  return data;
}

export async function getSettings(req: Request, res: Response): Promise<void> {
  try {
    const rawKey = req.params.key || req.query.key;
    const key = typeof rawKey === "string" ? rawKey : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const query: Record<string, any> = {};

    if (key) query.key = key;
    if (category) query.category = category;
    // Policy texts are large and only needed on policy pages: the full list leaves them out
    // (each page asks for its own key; the CMS asks for ?category=policies).
    if (!key && !category) query.category = { $ne: "policies" };

    const [settings, liveCounts] = await Promise.all([
      SiteSetting.find(query).lean(),
      key || category ? null : getLiveCounts().catch(() => null),
    ]);

    // The community list also holds staff notes (who is hidden) and cards copied from payments. Visitors get
    // the people from /community/directory, so here only the cards staff added and show.
    if (!(req as any).adminUser) {
      const open = (settings as any[]).filter((s) => !STAFF_ONLY.includes(s.key));
      settings.splice(0, settings.length, ...open);
      for (const item of settings as any[]) {
        if (item.key !== "community_directory") continue;
        item.data = {
          spotlight: (item.data?.spotlight || []).filter((c: any) => !isCopiedCard(c) && c.isPublicConsent !== false),
        };
      }
    }

    // Until the details are next saved, the certificate's registered address stands for the earlier short one everywhere.
    const shortAddress = (settings as any[]).some((s) => s.key === "org_profile" && s.data?.registeredAddress?.trim() === EARLIER_ADDRESS);
    const settingsMap: Record<string, any> = {};
    for (const item of settings as any[]) {
      if (shortAddress) {
        const to = ORG_DEFAULTS.registeredAddress;
        item.data = followChanges(item.key, item.data, { texts: [{ kind: "address", from: EARLIER_ADDRESS, to }], people: [] });
      }
      if (item.key === "org_profile" && item.data) item.data = withCertificateDetails(item.data);
      settingsMap[item.key] = item.data;
    }
    if (liveCounts) settingsMap.live_counts = liveCounts;

    res.json({
      success: true,
      data: key && settingsMap[key] ? settingsMap[key] : settingsMap,
      // The CMS's policy editor reads a category from here. The full list is large and is sent once.
      ...(category ? { all: settingsMap } : {}),
    });
  } catch (error: any) {
    console.error("getSettings error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function updateSetting(req: Request, res: Response): Promise<void> {
  try {
    const key = String(req.params.key || "");
    const { data, category } = req.body;

    if (!key || !/^[a-z0-9_]{2,60}$/.test(key)) {
      res.status(400).json({ success: false, message: "A valid setting key is required" });
      return;
    }
    if (!data || typeof data !== "object") {
      res.status(400).json({ success: false, message: "Setting data must be an object" });
      return;
    }
    if ((req as any).removedKeys?.length) {
      res.status(400).json({
        success: false,
        message: "Nothing was saved: part of this change could not be stored. Reload the CMS page and try again.",
      });
      return;
    }
    if (JSON.stringify(data).length > 200_000) {
      res.status(413).json({ success: false, message: "Setting is too large" });
      return;
    }

    if (key === "alert_emails") {
      const wrong = Object.entries(data).find(([form, email]) => !ALERT_FORMS.includes(form) || (email !== "" && !EMAIL.test(String(email))));
      if (wrong) {
        res.status(400).json({ success: false, message: `"${String(wrong[1]).slice(0, 80)}" is not a valid email address. Nothing was saved.` });
        return;
      }
    }

    const before: any = await SiteSetting.findOne({ key }).select("data").lean();
    const updated = await SiteSetting.findOneAndUpdate(
      { key },
      {
        $set: {
          // Only the hand-made cards are edited here; the list of hidden people has its own switch.
          ...(key === "community_directory" ? { "data.spotlight": data.spotlight || [] } : { data }),
          ...(category ? { category } : {}),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    // The same detail in other settings follows. The change itself is saved whether or not this works.
    const linked = await updateLinkedSettings(key, before?.data, data).catch((err) => {
      console.error("updateLinkedSettings error:", err);
      return [];
    });
    clearOrgProfileCache();
    invalidateCache("settings");
    if (key === "community_directory") invalidateCache("community");
    await logAudit({
      req,
      action: "cms.settings:edit",
      resourceType: "site_setting",
      resourceId: key,
      reason: `Website setting "${key}" updated${linked.length ? `; same details updated in ${linked.map((l) => l.key).join(", ")}` : ""}`,
    });

    res.json({
      success: true,
      message: `Setting '${key}' updated successfully. Changes are live across the site.`,
      data: updated?.data || data,
      linked: [...new Set(linked.map((l) => l.label))],
    });
  } catch (error: any) {
    console.error("updateSetting error:", error);
    res.status(500).json({ success: false, message: "Failed to update setting" });
  }
}
