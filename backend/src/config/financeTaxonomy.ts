/**
 * Classification lists from the Centralised Financial Reporting System spec.
 * Static on purpose: served without a database read and shared by validation,
 * reports and the CMS forms, so every module uses the same codes.
 */

export interface TaxonomyItem {
  code: string;
  name: string;
}

/** The eight official ISLAH work areas, plus GEN for receipts not tied to a sector. */
export const WORK_AREAS: TaxonomyItem[] = [
  { code: "EDU", name: "Education & Learning" },
  { code: "HLT", name: "Healthcare & Well-being" },
  { code: "WYE", name: "Women & Youth Empowerment" },
  { code: "SLE", name: "Skills, Livelihoods & Entrepreneurship" },
  { code: "SJL", name: "Social Justice & Legal Empowerment" },
  { code: "AGR", name: "Agriculture & Rural Livelihoods" },
  { code: "ENV", name: "Environment & Sustainable Development" },
  { code: "HRR", name: "Humanitarian Relief & Rehabilitation" },
];

export const GENERAL_FUND: TaxonomyItem = { code: "GEN", name: "General / Unrestricted Fund" };

export const INCOME_HEADS: TaxonomyItem[] = [
  { code: "individual_donation", name: "Individual Donations" },
  { code: "organizational_donation", name: "Organizational Donations" },
  { code: "grant", name: "Grants" },
  { code: "individual_sponsorship", name: "Individual Sponsorships" },
  { code: "organizational_sponsorship", name: "Organizational Sponsorships" },
  { code: "individual_membership", name: "Individual Membership Fees" },
  { code: "organizational_membership", name: "Organizational Membership Fees" },
  { code: "programme_income", name: "Programme-related Income" },
  { code: "interest_income", name: "Interest Income" },
  { code: "other_income", name: "Other Authorised Income" },
];

export const EXPENSE_HEADS: TaxonomyItem[] = [
  ...WORK_AREAS.map((w) => ({ code: `programme_${w.code.toLowerCase()}`, name: `${w.name} Expenses` })),
  { code: "capital", name: "Capital Expenditure" },
  { code: "administrative", name: "Administrative Expenses" },
  { code: "staff", name: "Staff Expenses" },
  { code: "other_expense", name: "Other Authorised Expenses" },
];

export const OFFICES: TaxonomyItem[] = [
  { code: "DBG", name: "Registered Office – Darbhanga, Bihar" },
  { code: "DEL", name: "Administrative Office – New Delhi" },
  { code: "PAT", name: "Regional Office – Patna, Bihar" },
  { code: "MRT", name: "Regional Office – Meerut, Uttar Pradesh" },
];

export const FUNDING_SOURCES: TaxonomyItem[] = [
  { code: "general", name: "General / Unrestricted Funds" },
  { code: "restricted_donation", name: "Restricted Donation" },
  { code: "grant", name: "Grant" },
  { code: "sponsorship", name: "Sponsorship" },
  { code: "membership", name: "Membership Fees" },
  { code: "csr", name: "CSR Contribution" },
];

const codeSet = (items: TaxonomyItem[]) => new Set(items.map((i) => i.code));
const WORK_AREA_CODES = new Set([...codeSet(WORK_AREAS), GENERAL_FUND.code]);
const INCOME_HEAD_CODES = codeSet(INCOME_HEADS);
const OFFICE_CODES = codeSet(OFFICES);
const FUNDING_SOURCE_CODES = codeSet(FUNDING_SOURCES);

/** Older screens saved non-standard sector codes; read them as the spec's codes. */
export const LEGACY_WORK_AREA_ALIASES: Record<string, string> = {
  WMN: "WYE",
  SKL: "SLE",
  JST: "SJL",
  RLF: "HRR",
};

/** Returns the upper-cased work-area code, or GEN when missing/unknown. */
export function normalizeWorkArea(value: unknown): string {
  const raw = String(value || "").trim().toUpperCase();
  const code = LEGACY_WORK_AREA_ALIASES[raw] || raw;
  return WORK_AREA_CODES.has(code) ? code : GENERAL_FUND.code;
}

/** Every stored value that means this work area: older codes too, and for GEN also "nothing chosen". */
export function workAreaValues(value: unknown): (string | null)[] {
  const code = normalizeWorkArea(value);
  const older = Object.keys(LEGACY_WORK_AREA_ALIASES).filter((k) => LEGACY_WORK_AREA_ALIASES[k] === code);
  return [code, ...older, ...(code === GENERAL_FUND.code ? [null, ""] : [])];
}

export function workAreaName(code: string): string {
  return [...WORK_AREAS, GENERAL_FUND].find((w) => w.code === code)?.name || `Work Area ${code}`;
}

export function expenseHeadName(code?: string): string {
  return EXPENSE_HEADS.find((h) => h.code === code)?.name || code || "Not classified";
}

export function isIncomeHead(value: unknown): boolean {
  return INCOME_HEAD_CODES.has(String(value || ""));
}

export function isOffice(value: unknown): boolean {
  return OFFICE_CODES.has(String(value || ""));
}

export function isFundingSource(value: unknown): boolean {
  return FUNDING_SOURCE_CODES.has(String(value || ""));
}

export function incomeHeadName(code?: string): string | undefined {
  return INCOME_HEADS.find((h) => h.code === code)?.name;
}

/** Best-guess income head for a receipt that arrived without one (gateway, legacy rows). */
export function inferIncomeHead(opts: { donorType?: string; financialType?: string; isMembership?: boolean }): string {
  const corporate = opts.donorType === "Corporate";
  if (opts.isMembership || /membership/i.test(opts.financialType || "")) {
    return corporate ? "organizational_membership" : "individual_membership";
  }
  if (/sponsor/i.test(opts.financialType || "")) {
    return corporate ? "organizational_sponsorship" : "individual_sponsorship";
  }
  if (/grant/i.test(opts.financialType || "")) return "grant";
  return corporate ? "organizational_donation" : "individual_donation";
}

export function getTaxonomy() {
  return {
    workAreas: WORK_AREAS,
    generalFund: GENERAL_FUND,
    incomeHeads: INCOME_HEADS,
    expenseHeads: EXPENSE_HEADS,
    offices: OFFICES,
    fundingSources: FUNDING_SOURCES,
  };
}
