import type { Request } from "express";
import { Application } from "../models/Application.js";
import type { RbacRequest } from "../middlewares/rbac.js";
import { ALL_TYPES, applicationTypes } from "./applicationAccess.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { istDay, istDayRange } from "../utils/dateUtils.js";
import { csvFile } from "../utils/csv.js";

/** Largest download in one go; the reply must stay under Vercel's size limit. */
export const EXPORT_LIMIT = 5000;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The only type this person may see (HR: job applications), or the type asked for. Empty means several. */
export function shownType(req: Request): string {
  const types = applicationTypes((req as RbacRequest).adminUser, "view");
  return types.length === 1 ? types[0] : text(req.query.type);
}

/**
 * The database filter for ?type, status ("Pending,Under Review"), archived, search, position, qualification,
 * experience, state, from and to. The list, the figures and the download all use it, so they always agree.
 */
export function applicationFilter(req: Request, leaveOut: Array<"status"> = []): Record<string, any> {
  const q = req.query;
  const and: Record<string, any>[] = [];

  const types = applicationTypes((req as RbacRequest).adminUser, "view");
  if (types.length < ALL_TYPES) and.push({ type: { $in: types } });
  if (text(q.type)) and.push({ type: text(q.type) });

  if (!leaveOut.includes("status")) {
    const statuses = text(q.status).split(",").map((s) => s.trim()).filter(Boolean);
    if (statuses.length) and.push({ status: { $in: statuses } });
    else if (q.archived === "true") and.push({ status: "Archived" });
    else if (q.archived === "false") and.push({ status: { $ne: "Archived" } });
  }

  // A job application's position is also its message, which older ones may have on its own.
  const position = text(q.position);
  if (position) and.push({ $or: [{ "formData.position": position }, { "formData.position": null, message: position }] });
  const language = text(q.language);
  if (language) and.push({ preferredLanguage: language === "en" ? { $in: ["en", null] } : language });
  if (text(q.qualification)) and.push({ "formData.qualification": text(q.qualification) });
  if (text(q.experience)) and.push({ "formData.experience": text(q.experience) });

  // Before the form asked for the state separately, it was typed into the city box ("Darbhanga, Bihar").
  const state = text(q.state);
  if (state) and.push({ $or: [{ state }, { state: { $in: [null, ""] }, city: { $regex: escapeRegex(state), $options: "i" } }] });

  const { from, to } = istDayRange(q.from, q.to);
  if (from || to) and.push({ createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });

  const search = text(q.search);
  if (search) {
    const rx = { $regex: escapeRegex(search), $options: "i" };
    and.push({ $or: [{ fullName: rx }, { email: rx }, { phone: rx }, { applicationId: rx }, { organization: rx }] });
  }
  return and.length ? { $and: and } : {};
}

/** Figures for the chosen filters (whatever the status), and the values each filter list can offer. */
export async function applicationSummary(req: Request) {
  const type = shownType(req);
  // The filter lists offer only values from the applications this person may see.
  const ofType: Record<string, any> = { type: { $in: applicationTypes((req as RbacRequest).adminUser, "view").filter((t) => !type || t === type) } };
  const [groups, positions, messages, qualifications, experiences, states, languages] = await Promise.all([
    Application.aggregate<{ _id: { position: string | null; status: string }; count: number }>([
      { $match: applicationFilter(req, ["status"]) },
      { $group: { _id: { position: { $ifNull: ["$formData.position", "$message"] }, status: "$status" }, count: { $sum: 1 } } },
    ]),
    Application.distinct("formData.position", ofType),
    type === "career" ? Application.distinct("message", { type, "formData.position": null }) : Promise.resolve([]),
    Application.distinct("formData.qualification", ofType),
    Application.distinct("formData.experience", ofType),
    Application.distinct("state", ofType),
    Application.distinct("preferredLanguage", ofType),
  ]);

  const byStatus: Record<string, number> = {};
  const byPosition = new Map<string, { position: string; total: number; statuses: Record<string, number> }>();
  for (const { _id, count } of groups) {
    byStatus[_id.status] = (byStatus[_id.status] || 0) + count;
    if (type !== "career") continue;
    const position = _id.position || "Not given";
    const row = byPosition.get(position) || { position, total: 0, statuses: {} };
    row.total += count;
    row.statuses[_id.status] = (row.statuses[_id.status] || 0) + count;
    byPosition.set(position, row);
  }

  const list = (...values: unknown[][]) =>
    [...new Set(values.flat().filter((v): v is string => typeof v === "string" && v.trim() !== ""))].sort();
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    byStatus,
    byPosition: [...byPosition.values()].sort((a, b) => b.total - a.total || a.position.localeCompare(b.position)),
    options: {
      positions: list(positions, messages),
      qualifications: list(qualifications),
      experiences: list(experiences),
      states: list(states),
      languages: list(languages),
    },
  };
}

/** Form answers that have a column of their own, or are files and technical details. */
const NOT_EXTRA = new Set([
  "position", "qualification", "experience", "currentLocation", "cvFileUrl", "cvFileName", "resume", "photoUrl",
  "documents", "accountContact", "profilePhotoUrl", "reviewNotes", "fullName", "name", "email", "phone", "countryCode", "city", "state",
  "organization", "organisation", "message", "declaration", "turnstileToken", "typed",
]);
const IDENTITY = /^(pan|aadhaar|aadhar)(card|no|number)?$/i;

const heading = (key: string) =>
  key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function plain(value: unknown): string {
  if (Array.isArray(value)) return value.map(plain).filter(Boolean).join("; ");
  if (value === true) return "Yes";
  if (value === false) return "No";
  return value === null || value === undefined || typeof value === "object" ? "" : String(value);
}

const fileLink = (url: unknown) => (!url ? "" : /^https?:\/\//.test(String(url)) ? String(url) : "On file in the CMS");

/** The CV, the photo and the other files of an application, each in its own column. */
function filesOf(r: any): { resume: string; photo: string; others: string } {
  const documents = Object.entries((r.formData?.documents || {}) as Record<string, any>).filter(([, d]) => d?.url);
  // Job applications keep the resume outside the documents. Older forms sent the first file, even a photo, as the resume.
  const main = r.resumeUrl || r.formData?.cvFileUrl || r.formData?.resume?.url;
  const mainResume = documents.some(([, d]) => d.url === main) ? "" : fileLink(main);
  const pick = (keys: string[]) => fileLink(documents.find(([key]) => keys.includes(key))?.[1].url);
  return {
    resume: pick(RESUME_KEYS) || mainResume,
    photo: pick(["photo"]) || fileLink(r.formData?.photoUrl),
    others: documents
      .filter(([key]) => key !== "photo" && !RESUME_KEYS.includes(key))
      .map(([key, d]) => `${heading(key)}: ${fileLink(d.url)}`)
      .join("; "),
  };
}
const RESUME_KEYS = ["cv", "supportingDoc", "resume"];

/** One row per application and one column per answer, ready for filters and pivot tables in Excel. */
const names = new Intl.DisplayNames(["en"], { type: "language" });
const languageName = (code?: string) => {
  try {
    return names.of(code || "en") || code;
  } catch {
    return code;
  }
};

export function applicationsCsv(rows: any[], { showIdentity }: { showIdentity: boolean }): string {
  const hasCareers = rows.some((r) => r.type === "career");
  const extraKeys = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.formData || {})) {
      if (NOT_EXTRA.has(key) || (IDENTITY.test(key) && !showIdentity) || !plain(value)) continue;
      extraKeys.add(key);
    }
  }
  const extras = [...extraKeys];
  const columns: Array<[string, (r: any) => unknown]> = [
    ["Application ID", (r) => r.applicationId],
    ["Type", (r) => heading(String(r.type || ""))],
    ["Date", (r) => istDay(r.createdAt)],
    ["Status", (r) => r.status],
    ...(hasCareers
      ? ([
          ["Position", (r) => r.formData?.position || (r.type === "career" ? r.message : "")],
          ["Qualification", (r) => r.formData?.qualification],
          ["Experience", (r) => r.formData?.experience],
        ] as Array<[string, (r: any) => unknown]>)
      : []),
    ["Name", (r) => r.fullName],
    ["Email", (r) => r.email],
    // Brackets keep Excel from reading +91 as a formula.
    ["Phone", (r) => `(${r.countryCode || "+91"}) ${r.phone}`],
    ["City", (r) => r.city],
    ["State", (r) => r.state],
    ["Organisation", (r) => r.organization],
    ["Work areas", (r) => plain([...(r.selectedSectors || []), ...(r.subclassifications || [])])],
    ["Message", (r) => (r.type === "career" ? "" : r.message)],
    ["Resume", (r) => filesOf(r).resume],
    ["Photo", (r) => filesOf(r).photo],
    ["Other files", (r) => filesOf(r).others],
    ["Review notes", (r) => r.formData?.reviewNotes],
    ["Form language", (r) => languageName(r.preferredLanguage)],
    ["In their own words", (r) => Object.entries(r.formData?.typed || {}).filter(([key]) => showIdentity || !IDENTITY.test(key)).map(([key, words]) => `${heading(key)}: ${words}`).join(" | ")],
    ["Checked English", (r) => r.englishTranslation?.text],
    ...extras.map((key): [string, (r: any) => unknown] => [heading(key), (r) => plain(r.formData?.[key])]),
  ];
  return csvFile(columns.map(([title]) => title), rows.map((row) => columns.map(([, value]) => plain(value(row)))));
}
