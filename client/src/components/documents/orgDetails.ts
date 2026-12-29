/**
 * Statutory and contact details printed on receipts and certificates.
 * Source: client/legal.txt (registration & tax details) and the receipt templates.
 */
export const ORG = {
  name: "ISLAH Welfare Foundation",
  nameUpper: "ISLAH WELFARE FOUNDATION",
  tagline: "Care. Empower. Uplift.",
  constitution: "Registered Trust",
  regNo: "26/2015",
  regDate: "2015-04-01",
  regAuthority: "Sub Registrar, Darbhanga, Bihar",
  pan: "AABTI2820H",
  approval80G: "AABTI2820HF20261",
  /** Sections of the Income-tax Act, 2025, as on the certificates. */
  approval80GSection: "354(4)",
  approval80GFrom: "2026-04-01",
  registration12AB: "AABTI2820HE20261",
  registration12ABSection: "332(8)",
  registration12ABFrom: "2026-04-01",
  darpan: "BR/2016/0104660",
  // Entered in the CMS; nothing is shown until then.
  csr1: "",
  tan: "",
  registeredAddress: "Bathiya, Post-Bathiya, Bathia, Darbhanga, Bihar-847423, India",
  registeredOffice: "Bathiya, Post-Bathiya, Bathia, Darbhanga, Bihar",
  adminOffice: "B-144, Abul Fazal Enclave-II, Okhla, New Delhi, Delhi-110025",
  /** Short forms printed on the back of the membership card. */
  cardRegisteredAddress: "Bathiya, Darbhanga, Bihar-847423",
  cardAdminOffice: "B-144, Abul Fazal Enclave-II, Okhla, New Delhi, Delhi-110025",
  phone: "+91 9811861633",
  email: "info@iwfindia.org",
  /** Printed at the foot of donation receipts. */
  receiptEmail: "finance@iwfindia.org",
  website: "www.iwfindia.org",
  // From the CMS only: an old account number must never show while the page loads.
  bankAccountName: "",
  bankAccountNo: "",
  bankAccountType: "",
  bankIfsc: "",
  bankMicr: "",
  bankName: "",
  bankBranch: "",
  chequePayableTo: "ISLAH WELFARE FOUNDATION",
  certificates: {} as Record<string, string>,
};

export type OrgProfile = typeof ORG;

/** Built-in values, never changed: the starting point on the server and the browser alike. */
export const ORG_DEFAULTS: OrgProfile = { ...ORG, certificates: {} };

/** Saved CMS profile ("org_profile") as stored in the database. */
export interface SavedOrgProfile {
  name?: string;
  tagline?: string;
  constitution?: string;
  regNo?: string;
  regDate?: string;
  regAuthority?: string;
  registeredAddress?: string;
  adminOffice?: string;
  cardRegisteredAddress?: string;
  cardAdminOffice?: string;
  website?: string;
  receiptEmail?: string;
  pan?: string;
  reg12AB?: string;
  reg12ABSection?: string;
  reg12ABFrom?: string;
  approval80G?: string;
  approval80GSection?: string;
  approval80GFrom?: string;
  darpan?: string;
  csr1?: string;
  tan?: string;
  bankAccountName?: string;
  bankAccountNo?: string;
  bankAccountType?: string;
  bankIfsc?: string;
  bankMicr?: string;
  bankName?: string;
  bankBranch?: string;
  chequePayableTo?: string;
  certificates?: Record<string, string>;
}

/**
 * The organisation profile as the website shows it: CMS values over the built-in ones.
 * Pure, so a page renders the same on the server and in the browser for the same settings.
 */
export function buildOrg(
  saved?: SavedOrgProfile,
  contact?: { primaryPhone?: string; primaryEmail?: string },
  offices?: Array<{ badge?: string; address?: string }>
): OrgProfile {
  const org: OrgProfile = { ...ORG_DEFAULTS, certificates: {} };
  if (saved) {
    const keep = <K extends keyof OrgProfile>(k: K, v: OrgProfile[K] | undefined) => {
      if (v !== undefined && v !== null) org[k] = v;
    };
    keep("name", saved.name);
    if (saved.name) org.nameUpper = saved.name.toUpperCase();
    keep("tagline", saved.tagline);
    keep("constitution", saved.constitution);
    keep("regNo", saved.regNo);
    keep("regDate", saved.regDate);
    keep("regAuthority", saved.regAuthority);
    keep("pan", saved.pan);
    keep("registration12AB", saved.reg12AB);
    keep("registration12ABSection", saved.reg12ABSection || undefined);
    keep("registration12ABFrom", saved.reg12ABFrom);
    keep("approval80G", saved.approval80G);
    keep("approval80GSection", saved.approval80GSection || undefined);
    keep("approval80GFrom", saved.approval80GFrom);
    keep("darpan", saved.darpan);
    keep("csr1", saved.csr1);
    keep("tan", saved.tan);
    keep("website", saved.website);
    keep("receiptEmail", saved.receiptEmail || undefined);
    if (saved.registeredAddress) {
      org.registeredAddress = saved.registeredAddress;
      org.registeredOffice = shortAddress(saved.registeredAddress);
    }
    for (const k of [
      "bankAccountName",
      "bankAccountNo",
      "bankAccountType",
      "bankIfsc",
      "bankMicr",
      "bankName",
      "bankBranch",
      "chequePayableTo",
    ] as const) {
      keep(k, saved[k]);
    }
    org.certificates = { ...(saved.certificates || {}) };
  }
  // Administrative office: edited once, on the Contact page's office list.
  const admin = offices?.find((o) => /administrative/i.test(o.badge || ""))?.address?.trim();
  if (admin) org.adminOffice = admin;
  org.cardRegisteredAddress = cardAddress(saved?.cardRegisteredAddress, org.registeredAddress, "registeredAddress", "cardRegisteredAddress");
  org.cardAdminOffice = cardAddress(saved?.cardAdminOffice, org.adminOffice, "adminOffice", "cardAdminOffice");
  if (contact?.primaryPhone) org.phone = contact.primaryPhone;
  if (contact?.primaryEmail) org.email = contact.primaryEmail;
  return org;
}

/**
 * The address on the membership card: its own wording from the CMS, else the built-in short form while the
 * office has not moved, else the office's full address, so the card never shows an old office.
 */
function cardAddress(
  own: string | undefined,
  full: string,
  fullKey: "registeredAddress" | "adminOffice",
  cardKey: "cardRegisteredAddress" | "cardAdminOffice"
): string {
  if (own?.trim()) return own.trim();
  const same = (v: string) => v.toLowerCase().replace(/\bindia\b/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
  return same(full) === same(ORG_DEFAULTS[fullKey]) ? ORG_DEFAULTS[cardKey] : full.replace(/[\s,]+India\s*$/i, "");
}

/**
 * Copies the CMS values into ORG, for receipts, certificates and brochures generated on a click
 * (outside rendering). Pages should use useSiteSettings().org instead.
 */
export function applyOrgProfile(
  saved?: SavedOrgProfile,
  contact?: { primaryPhone?: string; primaryEmail?: string },
  offices?: Array<{ badge?: string; address?: string }>
) {
  Object.assign(ORG, buildOrg(saved, contact, offices));
}

/** "Bathiya, Darbhanga, Bihar-847423, India" → "Bathiya, Darbhanga, Bihar". */
export function shortAddress(address: string): string {
  return address
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^india$/i.test(p))
    .join(", ")
    .replace(/\s*[-–]\s*\d{6}\b/, "");
}

/** "2026-04-01" → "01 April 2026"; other text is returned unchanged. */
export function formatOrgDate(value?: string): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
}
