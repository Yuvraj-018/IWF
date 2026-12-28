/**
 * Downloadable files linked across the website. The CMS (Site-wide › Organisation & Documents)
 * saves replacements in the "site_documents" setting; these URLs are used only until it loads.
 * Keys match cms/src/config/siteDocuments.ts.
 */
const R2 = "https://pub-9df833ce82f4452db02dda1a3edca3d4.r2.dev/docs";

export const DEFAULT_DOCUMENTS = {
  "annual-report-latest": `${R2}/islah_annual_report_latest.pdf`,
  // Until its own file is uploaded in the CMS, the compendium link opens the annual report as before.
  "policies-compendium": `${R2}/islah_annual_report_latest.pdf`,
  "foundation-brochure": `${R2}/islah_foundation_brochure.pdf`,
  "focus-areas": `${R2}/list_of_focus_areas_what_we_do.pdf`,
  // Every page has its own document: uploading one never changes another page. Until a page's own file is
  // uploaded, it shows the original file here, never what was uploaded for a different page.
  "volunteer-handbook": `${R2}/get_involved_and_volunteer_handbook.pdf`,
  "get-involved-handbook": `${R2}/get_involved_and_volunteer_handbook.pdf`,
  "membership-handbook": `${R2}/get_involved_and_volunteer_handbook.pdf`,
  "mentor-handbook": `${R2}/get_involved_and_volunteer_handbook.pdf`,
  "partner-brochure": `${R2}/islah_foundation_brochure.pdf`,
  "sponsor-brochure": `${R2}/islah_foundation_brochure.pdf`,
  "banking-details": `${R2}/official_banking_and_contact_details.pdf`,
  "fundraising-guide": `${R2}/fundraising_for_community_relief.pdf`,
  "programme-education": `${R2}/programs/education_and_learning_centres.pdf`,
  "programme-healthcare": `${R2}/programs/healthcare_and_emergency_relief.pdf`,
  "programme-skills": `${R2}/programs/skills_livelihood_and_vocational_training.pdf`,
  "programme-women": `${R2}/programs/women_and_youth_empowerment.pdf`,
  "programme-agriculture": `${R2}/programs/agriculture_and_sustainable_livelihoods.pdf`,
} as const;

export type SiteDocumentKey = keyof typeof DEFAULT_DOCUMENTS;
type SavedDocuments = Record<string, { url?: string } | undefined>;

export function resolveDocument(key: SiteDocumentKey, saved?: SavedDocuments): string {
  return saved?.[key]?.url || DEFAULT_DOCUMENTS[key];
}

/** Kept when the CMS settings load, so code outside React can use docUrl too. */
let live: SavedDocuments = {};

export const docUrl = (key: SiteDocumentKey): string => resolveDocument(key, live);

export function applySiteDocuments(saved?: SavedDocuments) {
  if (saved) live = saved;
}
