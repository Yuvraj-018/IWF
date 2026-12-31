/**
 * Who may open what, where more than one permission will do. The first entry is the narrowest one:
 * it is what an access request asks for. The backend checks the same (services/applicationAccess.ts).
 */
const MEMBERSHIP = "membership.application:view";

export const APPLICATION_ACCESS: Record<string, string[]> = {
  volunteer: ["community.volunteer:view", MEMBERSHIP],
  mentor: ["community.volunteer:view", MEMBERSHIP],
  partner: ["community.partner:view", MEMBERSHIP],
  sponsor: ["community.partner:view", MEMBERSHIP],
  career: ["cms.career_application:view", MEMBERSHIP],
};
export const VOLUNTEERS = APPLICATION_ACCESS.volunteer;
export const PARTNERS = APPLICATION_ACCESS.partner;
export const CAREER_APPLICATIONS = APPLICATION_ACCESS.career;
export const ANY_APPLICATION = [...new Set(Object.values(APPLICATION_ACCESS).flat())];

const REVIEW: Record<string, string> = {
  volunteer: "community.volunteer:edit",
  mentor: "community.volunteer:edit",
  partner: "community.partner:edit",
  sponsor: "community.partner:edit",
  career: "cms.career_application:review",
};
export const reviewAccess = (type: string): string[] => ["membership.application:review", ...(REVIEW[type] ? [REVIEW[type]] : [])];

export const TAX_80G = ["finance.report:view", "finance.donation:view"];
/** The forms hub: every kind of application, 80G requests and website enquiries, each tab for those who may see it. */
export const FORMS_HUB = ["cms.contact:view", ...ANY_APPLICATION, ...TAX_80G];
export const MEMBER_LIST = ["community.directory:view", "membership.member:view"];
export const COMMUNITY_OVERVIEW = ["community.overview:view", "community.directory:view"];
export const DONOR_LIST = ["community.directory:view"];

/** Messages sent from the website: the "Contact Inquiries" tab of the forms hub. */
export const CONTACT_ENQUIRIES = "/applications?tab=contact_inquiries";

/** Reports of patient cases: patient staff, and those who read finance reports. */
export const PATIENT_RECORDS = ["cms.patient:view", "finance.report:view"];

const FINANCE_PAGES: Array<[string, string[]]> = [
  ["/finance/expenses", ["finance.expense:view"]],
  ["/finance/reconciliation", ["finance.reconciliation:view"]],
  ["/finance/reports", ["finance.report:view"]],
  ["/finance/receipts", ["finance.receipt:view"]],
  ["/finance/refunds", ["finance.refund:view"]],
  ["/finance/budgets", ["finance.budget:view"]],
  ["/finance", ["finance.donation:view"]],
];
/** Pages the dashboards link to, longest path first. Used to leave out links a person cannot open. */
const PAGES: Array<[string, string[]]> = [
  ...FINANCE_PAGES,
  ["/membership", ["membership.member:view"]],
  ["/volunteers", VOLUNTEERS],
  ["/partners", PARTNERS],
  ["/community/members", MEMBER_LIST],
  ["/community/donors", DONOR_LIST],
  ["/community/partners", PARTNERS],
  ["/community/volunteers", VOLUNTEERS],
  ["/community", COMMUNITY_OVERVIEW],
  ["/careers/applications", CAREER_APPLICATIONS],
  ["/careers", ["cms.career:view"]],
  ["/applications", FORMS_HUB],
  ["/governance/financial-reports", ["finance.report:view"]],
  ["/governance", ["governance.report:view"]],
  ["/programmes/initiatives", ["programme.initiative:view"]],
  ["/programmes/reports", ["programme.impact:view"]],
  ["/programmes/patient-reports", PATIENT_RECORDS],
  ["/programmes", ["programme.overview:view"]],
  ["/cms/approvals", ["cms.content:review"]],
  ["/cms/", ["cms.settings:view"]],
  ["/cms", ["cms.dashboard:view"]],
  ["/news", ["cms.news:view"]],
  ["/stories", ["cms.story:view"]],
  ["/media", ["cms.media:view"]],
  ["/publications", ["cms.publication:view"]],
  ["/patients", ["cms.patient:view"]],
  ["/settings", ["cms.settings:view"]],
  ["/communications", ["comms.broadcast:view"]],
];

/** The permissions that open a page of the CMS; none means every staff member may open it. */
export function pageAccess(to: string): string[] {
  if (to.startsWith(CONTACT_ENQUIRIES)) return ["cms.contact:view"];
  const path = to.split("?")[0];
  return PAGES.find(([p]) => path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`))?.[1] ?? [];
}
