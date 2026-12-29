import { holds, type AdminUserContext } from "../middlewares/rbac.js";

/**
 * Which kinds of application a staff member may see, decide on, and see contact details of.
 * Membership staff ("membership.application") have all of them. Community staff have volunteers and mentors,
 * or partners and sponsors, and HR staff have job applications.
 */
const TYPES = ["volunteer", "mentor", "partner", "sponsor", "career"] as const;
export type ApplicationKind = (typeof TYPES)[number];
type Right = "view" | "review" | "contact";

const ALL: Record<Right, string> = {
  view: "membership.application:view",
  review: "membership.application:review",
  contact: "membership.application:view_pii",
};
const volunteers = { view: "community.volunteer:view", review: "community.volunteer:edit", contact: "community.volunteer:view_pii" };
// Partners and job applicants have no separate contact permission: whoever handles them needs to reach them.
const partners = { view: "community.partner:view", review: "community.partner:edit", contact: "community.partner:view" };
const jobs = { view: "cms.career_application:view", review: "cms.career_application:review", contact: "cms.career_application:view" };
const OF: Record<ApplicationKind, Record<Right, string>> = {
  volunteer: volunteers, mentor: volunteers, partner: partners, sponsor: partners, career: jobs,
};

export const applicationPermissions = (right: Right): string[] => [ALL[right], ...new Set(TYPES.map((t) => OF[t][right]))];

export const mayHandle = (user: AdminUserContext | undefined, right: Right, type: string): boolean =>
  holds(user, ALL[right]) || (type in OF && holds(user, OF[type as ApplicationKind][right]));

export const applicationTypes = (user: AdminUserContext | undefined, right: Right): ApplicationKind[] =>
  TYPES.filter((t) => mayHandle(user, right, t));
export const ALL_TYPES = TYPES.length;
