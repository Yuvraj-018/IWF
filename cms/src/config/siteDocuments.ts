/**
 * Downloadable files on the website (setting "site_documents": { [key]: { url, title } }).
 * Keep the keys in sync with client/src/content/siteDocuments.ts.
 */
export interface SiteDocument {
  key: string;
  title: string;
  usedOn: string;
}

export const SITE_DOCUMENTS: SiteDocument[] = [
  { key: "annual-report-latest", title: "Latest annual report", usedOn: "Media Hub, About, policy pages" },
  { key: "policies-compendium", title: "Statutory policies compendium", usedOn: "Policies (Download Complete Compendium)" },
  { key: "foundation-brochure", title: "Foundation brochure / profile", usedOn: "Partner, Get Involved, Media Hub" },
  { key: "focus-areas", title: "Focus areas — what we do", usedOn: "About › Overview, Media Hub" },
  { key: "volunteer-handbook", title: "Get involved & volunteer handbook", usedOn: "Volunteer, Get Involved" },
  { key: "banking-details", title: "Official banking & contact details", usedOn: "Donate" },
  { key: "fundraising-guide", title: "Fundraising for community relief", usedOn: "Policies" },
  { key: "programme-education", title: "Programme brochure — Education", usedOn: "Media Hub" },
  { key: "programme-healthcare", title: "Programme brochure — Healthcare", usedOn: "Media Hub" },
  { key: "programme-skills", title: "Programme brochure — Skills & livelihoods", usedOn: "Media Hub" },
  { key: "programme-women", title: "Programme brochure — Women & youth", usedOn: "Media Hub" },
  { key: "programme-agriculture", title: "Programme brochure — Agriculture", usedOn: "Media Hub" },
];

/** Legal identifiers in the organisation profile that can carry an uploaded certificate. */
export const CERTIFICATES: Array<{ key: string; field: string; label: string }> = [
  { key: "registration", field: "regNo", label: "Trust registration" },
  { key: "pan", field: "pan", label: "PAN" },
  { key: "reg12AB", field: "reg12AB", label: "12A / 12AB" },
  { key: "approval80G", field: "approval80G", label: "80G approval" },
  { key: "darpan", field: "darpan", label: "NGO Darpan" },
  { key: "csr1", field: "csr1", label: "CSR-1" },
  { key: "tan", field: "tan", label: "TAN" },
];
