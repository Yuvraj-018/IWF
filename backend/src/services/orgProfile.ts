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
  pan: string;
  reg12AB: string;
  reg12ABFrom: string;
  approval80G: string;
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
  registeredAddress: "Bathiya, Darbhanga, Bihar-847423, India",
  adminOffice: "B-144, Abul Fazal Enclave-II, Okhla, New Delhi, Delhi-110025, India",
  website: "www.iwfindia.org",
  phone: "+91 9811861633",
  email: "info@iwfindia.org",
  pan: "AABTI2820H",
  reg12AB: "AABTI2820HE2026",
  reg12ABFrom: "2026-04-01",
  approval80G: "AABTI2820HF2026",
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
    const saved = ((profile as any)?.data || {}) as Partial<OrgProfile>;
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

/** "Bathiya, Darbhanga, Bihar-847423, India" → "Darbhanga, Bihar" style short place name. */
export function shortPlace(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const meaningful = parts.filter((p) => !/^india$/i.test(p));
  return meaningful.slice(-2).join(", ").replace(/[-–]\s*\d{6}/, "").trim();
}

/**
 * For synchronous code (e.g. the email template): the last loaded profile, or the defaults.
 * Starts a background refresh when the copy is older than a minute.
 */
export function currentOrgProfile(): OrgProfile {
  if (!cached || Date.now() - cached.at >= TTL_MS) void getOrgProfile();
  return cached?.value || ORG_DEFAULTS;
}
