import { IMPACT_FIGURES } from "./impactFigures";

/**
 * Information shown on more than one website page, and the one place in the CMS where it is edited.
 * `pages` are ids from sitePages.ts; "all" means the header/footer of every page.
 * Keep in step with the client: a page listed here must really show the item.
 */
export interface SharedItem {
  id: string;
  label: string;
  editTo: string;
  editLabel: string;
  pages: string[] | "all";
  /** Other places that use it, in words. */
  alsoOn?: string;
  value: (settings: Record<string, any>) => string;
}

const join = (...v: unknown[]) => v.map((x) => String(x ?? "").trim()).filter(Boolean).join(" · ");
const officeAddress = (settings: Record<string, any>, badge: RegExp) =>
  String((settings.contact_offices?.offices || []).find((o: any) => badge.test(o?.badge || ""))?.address || "");

const ORG = { editTo: "/cms/organisation", editLabel: "Organisation & Documents" };

export const SHARED_ITEMS: SharedItem[] = [
  {
    id: "bank",
    label: "Bank account for offline donations",
    ...ORG,
    pages: ["donate", "donate-and-support"],
    alsoOn: "support options brochure",
    value: (s) => join(s.org_profile?.bankName, s.org_profile?.bankAccountNo, s.org_profile?.bankIfsc),
  },
  {
    id: "registration",
    label: "Registered name, PAN, 12AB and 80G numbers",
    editTo: "/cms/pages/legal-status",
    editLabel: "Legal Status & Compliance",
    pages: ["legal-status"],
    alsoOn: "donation receipts, document verification",
    value: (s) => join(s.org_profile?.name, s.org_profile?.pan, s.org_profile?.approval80G),
  },
  {
    id: "admin-office",
    label: "Administrative office address",
    editTo: "/cms/pages/contact",
    editLabel: "Contact",
    pages: "all",
    alsoOn: "Donate (cheque address), policies, receipts",
    value: (s) => officeAddress(s, /administrative/i),
  },
  {
    id: "contact",
    label: "Main phone and email",
    editTo: "/settings?tab=organization",
    editLabel: "Contact, Offices & Social",
    pages: "all",
    alsoOn: "Contact, Careers, Leadership, policies, membership cards, receipts",
    value: (s) => join(s.contact_info?.primaryPhone, s.contact_info?.primaryEmail),
  },
  {
    id: "social",
    label: "Social media links",
    editTo: "/settings?tab=organization",
    editLabel: "Contact, Offices & Social",
    pages: "all",
    alsoOn: "Careers",
    value: (s) =>
      Object.entries(s.social_links || {})
        .filter(([, v]) => v)
        .map(([k]) => k.charAt(0).toUpperCase() + k.slice(1))
        .join(", "),
  },
  {
    id: "announcements",
    label: "Announcement bar",
    editTo: "/settings?tab=announcements",
    editLabel: "Announcement Bar",
    pages: "all",
    value: (s) => {
      const n = (s.announcements?.items || []).filter((a: any) => a?.active !== false && a?.text?.trim()).length;
      return n ? `${n} message${n === 1 ? "" : "s"}` : "";
    },
  },
];

/** Impact figures read directly by programme pages (these pages have no counter fields of their own). */
const FIGURES_ON_PAGE: Record<string, string[]> = {
  skills: ["skillCentres", "youthTrained"],
  healthcare: ["patientsSupported", "partnerHospitals"],
  relief: ["mealsServed", "rationKits"],
};

export function sharedForPage(pageId: string): { own: SharedItem[]; everywhere: SharedItem[] } {
  const figures = (FIGURES_ON_PAGE[pageId] || []).flatMap((id): SharedItem[] => {
    const fig = IMPACT_FIGURES.find((f) => f.id === id);
    if (!fig) return [];
    return [
      {
        id: `figure-${id}`,
        label: fig.label,
        editTo: "/cms/impact-figures",
        editLabel: "Impact Figures",
        pages: [pageId],
        value: (s) => String(s.impact_figures?.[id] ?? ""),
      },
    ];
  });
  return {
    own: [...figures, ...SHARED_ITEMS.filter((i) => i.pages !== "all" && i.pages.includes(pageId))],
    everywhere: SHARED_ITEMS.filter((i) => i.pages === "all"),
  };
}
