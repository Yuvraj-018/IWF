/**
 * Downloadable files on the website (setting "site_documents": { [key]: { url, title } }).
 * Keep the keys in sync with client/src/content/siteDocuments.ts.
 */
export interface SiteDocument {
  key: string;
  title: string;
  usedOn: string;
  /** Shared file shown until this one is uploaded. Keep in step with FALLBACK in the client. */
  fallback?: string;
}

export const SITE_DOCUMENTS: SiteDocument[] = [
  { key: "annual-report-latest", title: "Latest annual report", usedOn: "Policy pages that have no PDF of their own" },
  { key: "policies-compendium", title: "Statutory policies compendium", usedOn: "Policies (Download Complete Compendium)" },
  { key: "foundation-brochure", title: "Foundation brochure / profile", usedOn: "Partner and Sponsor, until they have their own" },
  { key: "focus-areas", title: "Focus areas — what we do", usedOn: "About › Overview" },
  { key: "volunteer-handbook", title: "Volunteer handbook", usedOn: "Volunteer; the other Get Involved pages until they have their own" },
  { key: "get-involved-handbook", title: "Get Involved handbook", usedOn: "Get Involved", fallback: "volunteer-handbook" },
  { key: "membership-handbook", title: "Membership handbook", usedOn: "Membership", fallback: "volunteer-handbook" },
  { key: "mentor-handbook", title: "Mentorship handbook", usedOn: "Mentor", fallback: "volunteer-handbook" },
  { key: "partner-brochure", title: "Partnership brochure", usedOn: "Partner", fallback: "foundation-brochure" },
  { key: "sponsor-brochure", title: "Sponsorship brochure", usedOn: "Sponsor", fallback: "foundation-brochure" },
  { key: "support-options-brochure", title: "Support options brochure", usedOn: "Donate & Support" },
  { key: "banking-details", title: "Official banking & contact details", usedOn: "Donate" },
  { key: "fundraising-guide", title: "Fundraising for community relief", usedOn: "Medical treatment policy" },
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
