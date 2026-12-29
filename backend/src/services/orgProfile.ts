import { SiteSetting } from "../models/SiteSetting.js";

/**
 * The organisation's legal and contact details, edited in the CMS (Site-wide → Organisation & Documents,
 * setting "org_profile"; main phone/email in "contact_info"). Receipts, emails, document verification
 * and the website all read from here, so a correction is made once.
 *
 * DEFAULTS mirror client/legal.txt and are used only for fields that have never been saved.
 */
export interface OrgProfile {
  name: string;
  tagline: string;
  constitution: string;
  regNo: string;
  regDate: string;
  regAuthority: string;
  registeredAddress: string;
  adminOffice: string;
  website: string;
  phone: string;
  email: string;
  /** Printed at the foot of donation receipts. */
  receiptEmail: string;
  pan: string;
  reg12AB: string;
  /** Section of the Income-tax Act, 2025 the registration was granted under, as on the certificate. */
  reg12ABSection: string;
  reg12ABFrom: string;
  approval80G: string;
  approval80GSection: string;
  approval80GFrom: string;
  darpan: string;
  csr1: string;
  tan: string;
  bankAccountName: string;
  bankAccountNo: string;
  bankAccountType: string;
  bankIfsc: string;
  bankMicr: string;
  bankName: string;
  bankBranch: string;
  chequePayableTo: string;
  /** Uploaded certificate files, by identifier: registration, pan, reg12AB, approval80G, darpan, csr1, tan. */
  certificates: Record<string, string>;
}

export const ORG_DEFAULTS: OrgProfile = {
  name: "Islah Welfare Foundation",
  tagline: "Care. Empower. Uplift.",
  constitution: "Registered Trust",
  regNo: "26/2015",
  regDate: "2015-04-01",
  regAuthority: "Sub Registrar, Darbhanga, Bihar",
  // As on the income-tax registration and approval certificates.
  registeredAddress: "Bathiya, Post-Bathiya, Bathia, Darbhanga, Bihar-847423, India",
  adminOffice: "B-144, Abul Fazal Enclave-II, Okhla, New Delhi, Delhi-110025, India",
  website: "www.iwfindia.org",
  phone: "+91 9811861633",
  email: "info@iwfindia.org",
  receiptEmail: "finance@iwfindia.org",
  pan: "AABTI2820H",
  reg12AB: "AABTI2820HE20261",
  reg12ABSection: "332(8)",
  reg12ABFrom: "2026-04-01",
  approval80G: "AABTI2820HF20261",
  approval80GSection: "354(4)",
  approval80GFrom: "2026-04-01",
  darpan: "BR/2016/0104660",
  // Entered in the CMS; nothing is shown until then.
  csr1: "",
  tan: "",
  bankAccountName: "Islah Welfare Foundation",
  bankAccountNo: "1004451030069725",
  bankAccountType: "Savings Account",
  bankIfsc: "PUNBOMBGB06",
  bankMicr: "800811002",
  bankName: "Bihar Gramin Bank",
  bankBranch: "Baghant, Manigachi, Darbhanga, Bihar - 847423",
  chequePayableTo: "ISLAH WELFARE FOUNDATION",
  certificates: {},
};

/** The short form of the registered address saved before the income-tax certificates came. */
export const EARLIER_ADDRESS = "Bathiya, Darbhanga, Bihar-847423, India";

/** The saved profile with the certificate's address and sections, until staff save their own. */
export function withCertificateDetails<T extends Partial<OrgProfile>>(saved: T): T {
  return {
    ...saved,
    receiptEmail: saved.receiptEmail || ORG_DEFAULTS.receiptEmail,
    reg12ABSection: saved.reg12ABSection || ORG_DEFAULTS.reg12ABSection,
    approval80GSection: saved.approval80GSection || ORG_DEFAULTS.approval80GSection,
    ...(saved.registeredAddress?.trim() === EARLIER_ADDRESS ? { registeredAddress: ORG_DEFAULTS.registeredAddress } : {}),
  };
}

/** Cleared in the CMS means "not shown". The other details are printed on every receipt, so a blank keeps the last known one. */
const CLEARABLE = /^(csr1|tan|darpan|bank\w+|chequePayableTo)$/;

let cached: { at: number; value: OrgProfile } | null = null;
const TTL_MS = 60_000;

/** Saved profile merged over the defaults; cached for a minute. */
export async function getOrgProfile(): Promise<OrgProfile> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const [profile, contact, offices] = await Promise.all([
      SiteSetting.findOne({ key: "org_profile" }).select("data").lean(),
      SiteSetting.findOne({ key: "contact_info" }).select("data").lean(),
      SiteSetting.findOne({ key: "contact_offices" }).select("data").lean(),
    ]);
    // The administrative office address is edited once, on the Contact page's office list.
    const officeList = (((offices as any)?.data?.offices || []) as Array<{ badge?: string; address?: string }>);
    const adminAddress = officeList.find((o) => /administrative/i.test(o.badge || ""))?.address?.trim();
    const saved = withCertificateDetails(((profile as any)?.data || {}) as Partial<OrgProfile>);
    const info = ((contact as any)?.data || {}) as { primaryPhone?: string; primaryEmail?: string };
    const clean = Object.fromEntries(
      Object.entries(saved).filter(([k, v]) => v !== null && v !== undefined && (v !== "" || CLEARABLE.test(k)))
    ) as Partial<OrgProfile>;
    const value: OrgProfile = {
      ...ORG_DEFAULTS,
      ...clean,
      adminOffice: adminAddress || clean.adminOffice || ORG_DEFAULTS.adminOffice,
      phone: info.primaryPhone?.trim() || ORG_DEFAULTS.phone,
      email: info.primaryEmail?.trim() || ORG_DEFAULTS.email,
      certificates: { ...(saved.certificates || {}) },
    };
    cached = { at: Date.now(), value };
    return value;
  } catch (err) {
    console.error("getOrgProfile failed, using defaults:", err);
    return ORG_DEFAULTS;
  }
}

/** Call after the profile or contact details are saved. */
export function clearOrgProfileCache(): void {
  cached = null;
}
