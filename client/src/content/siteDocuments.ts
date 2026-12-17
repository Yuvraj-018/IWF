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
  "volunteer-handbook": `${R2}/get_involved_and_volunteer_handbook.pdf`,
  "banking-details": `${R2}/official_banking_and_contact_details.pdf`,
  "fundraising-guide": `${R2}/fundraising_for_community_relief.pdf`,
  "programme-education": `${R2}/programs/education_and_learning_centres.pdf`,
  "programme-healthcare": `${R2}/programs/healthcare_and_emergency_relief.pdf`,
  "programme-skills": `${R2}/programs/skills_livelihood_and_vocational_training.pdf`,
  "programme-women": `${R2}/programs/women_and_youth_empowerment.pdf`,
  "programme-agriculture": `${R2}/programs/agriculture_and_sustainable_livelihoods.pdf`,
} as const;

export type SiteDocumentKey = keyof typeof DEFAULT_DOCUMENTS;

/** Live URLs, updated in place when the CMS settings load (so non-React code can use docUrl too). */
const live: Record<string, string> = { ...DEFAULT_DOCUMENTS };

export function docUrl(key: SiteDocumentKey): string {
  return live[key] || DEFAULT_DOCUMENTS[key];
}

export function applySiteDocuments(saved?: Record<string, { url?: string } | undefined>) {
  if (!saved) return;
  for (const [k, v] of Object.entries(saved)) if (v?.url) live[k] = v.url;
}
