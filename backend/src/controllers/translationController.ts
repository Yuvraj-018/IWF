import { Request, Response } from "express";
import { Translation } from "../models/Translation.js";
import { Application } from "../models/Application.js";
import { Contact } from "../models/Contact.js";
import { Donation } from "../models/Donation.js";
import { Member } from "../models/Member.js";
import { invalidateCache } from "../middlewares/cache.js";
import { holds, type AdminUserContext, type RbacRequest } from "../middlewares/rbac.js";
import { mayHandle } from "../services/applicationAccess.js";
import { getActor, logAudit } from "../services/auditService.js";
import { isLanguageCode, placeholdersMatch, reviewedTranslations, tidyText } from "../services/translationService.js";

const MOST_AT_ONCE = 1000;

/** For the website: approved wording only. */
export async function getTranslations(req: Request, res: Response): Promise<void> {
  const lang = String(req.params.lang);
  if (!isLanguageCode(lang)) {
    res.status(400).json({ success: false, message: "Unknown language code" });
    return;
  }
  try {
    res.json({ success: true, data: await reviewedTranslations(lang) });
  } catch (error) {
    console.error("getTranslations error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** For the CMS: everything staff saved in a language, with its status. */
export async function listTranslations(req: Request, res: Response): Promise<void> {
  const lang = String(req.params.lang);
  if (!isLanguageCode(lang)) {
    res.status(400).json({ success: false, message: "Unknown language code" });
    return;
  }
  try {
    const rows = await Translation.find({ lang }).select("source text status updatedBy updatedAt -_id").lean();
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("listTranslations error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

/** Saves up to 1,000 texts of a language. An empty text removes the saved one. */
export async function saveTranslations(req: Request, res: Response): Promise<void> {
  const lang = String(req.params.lang);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!isLanguageCode(lang) || lang === "en") {
    res.status(400).json({ success: false, message: "Choose a language other than English" });
    return;
  }
  if (!entries?.length || entries.length > MOST_AT_ONCE) {
    res.status(400).json({ success: false, message: `Send between 1 and ${MOST_AT_ONCE} texts at a time` });
    return;
  }
  const writes: any[] = [];
  const updatedBy = getActor(req).email || getActor(req).name;
  for (const e of entries) {
    const source = typeof e?.source === "string" ? tidyText(e.source) : "";
    const text = typeof e?.text === "string" ? e.text.trim() : "";
    if (!source || source.length > 4000 || text.length > 8000) {
      res.status(400).json({ success: false, message: "One of the texts is empty or too long. Nothing was saved." });
      return;
    }
    if (text && !placeholdersMatch(source, text)) {
      res.status(400).json({ success: false, message: `Nothing was saved. This translation must keep every {} of the English: "${source.slice(0, 120)}"` });
      return;
    }
    writes.push(
      text
        ? { updateOne: { filter: { lang, source }, update: { $set: { text, status: e.status === "reviewed" ? "reviewed" : "draft", updatedBy } }, upsert: true } }
        : { deleteOne: { filter: { lang, source } } }
    );
  }
  try {
    await Translation.bulkWrite(writes, { ordered: false });
    invalidateCache("translations");
    await logAudit({ req, action: "cms.settings:edit", resourceType: "translation", resourceId: lang, reason: `${writes.length} website text(s) saved in "${lang}"` });
    res.json({ success: true, message: `${writes.length} ${writes.length === 1 ? "text" : "texts"} saved`, saved: writes.length });
  } catch (error) {
    console.error("saveTranslations error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}

const RECORDS: Record<string, { model: any; may: (user: AdminUserContext | undefined, doc: any) => boolean }> = {
  application: {
    model: Application,
    may: (user, doc) => mayHandle(user, "review", doc.type),
  },
  contact: { model: Contact, may: (user) => holds(user, "cms.contact:edit") },
  donation: { model: Donation, may: (user) => holds(user, "finance.donation:edit") },
  member: { model: Member, may: (user) => holds(user, "membership.member:edit") },
};

/** Staff's checked English of answers given in another language. The answers themselves are never changed. */
export async function saveEnglishTranslation(req: RbacRequest, res: Response): Promise<void> {
  const kind = RECORDS[String(req.params.kind)];
  const id = String(req.params.id);
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : null;
  // An enquiry's name goes nowhere but the list, so staff can put a wrongly translated one right here.
  const name = req.params.kind === "contact" && typeof req.body?.name === "string" ? req.body.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (!kind || !/^[a-f0-9]{24}$/i.test(id) || text === null || text.length > 10000) {
    res.status(400).json({ success: false, message: "The translation could not be read" });
    return;
  }
  try {
    const doc = await kind.model.findById(id).select("type").lean();
    if (!doc) {
      res.status(404).json({ success: false, message: "Record not found" });
      return;
    }
    if (!kind.may(req.adminUser, doc)) {
      res.status(403).json({ success: false, message: "You do not have permission to change this record" });
      return;
    }
    const actor = getActor(req);
    const englishTranslation = text ? { text, by: actor.name || actor.email, at: new Date() } : undefined;
    await kind.model.updateOne({ _id: id }, { $set: { ...(text ? { englishTranslation } : {}), ...(name ? { name } : {}) }, ...(text ? {} : { $unset: { englishTranslation: 1 } }) });
    await logAudit({ req, action: "record.translate", resourceType: String(req.params.kind), resourceId: id, reason: `${text ? "English translation saved" : "English translation removed"}${name ? "; name corrected" : ""}` });
    res.json({ success: true, message: text ? "English translation saved" : name ? "Name saved" : "English translation removed", data: englishTranslation || null });
  } catch (error) {
    console.error("saveEnglishTranslation error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
}
