import { EXTENDED_POLICY_CONTENT, type ExtendedPolicySlug } from "./policyDefaults";

/** A policy as saved in its own setting, "policy_<slug>" (category "policies"). */
export interface SavedPolicy {
  title: string;
  subtitle: string;
  effectiveDate: string;
  pdfUrl: string;
  sections: { heading: string; body: string[] }[];
}

export const POLICY_SLUGS = Object.keys(EXTENDED_POLICY_CONTENT) as ExtendedPolicySlug[];
/** Setting key of a policy; keep in step with policySettingKey in the client. */
export const policyKey = (slug: string) => `policy_${slug.replace(/-/g, "_")}`;
/** A saved policy counts only if it has content; Reset saves an empty record. */
export const hasPolicyContent = (p: any): p is SavedPolicy => Boolean(p && (p.title || p.sections?.length));

export function originalPolicy(slug: ExtendedPolicySlug): SavedPolicy {
  const p = EXTENDED_POLICY_CONTENT[slug];
  return {
    title: p.title,
    subtitle: p.subtitle,
    effectiveDate: p.effectiveDate || "",
    pdfUrl: "",
    sections: p.sections.map((s) => ({ heading: s.heading, body: Array.isArray(s.body) ? s.body : [s.body] })),
  };
}
