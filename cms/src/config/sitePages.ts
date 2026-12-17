/**
 * The public website, page by page: what each page shows and where in the CMS it comes from.
 *
 * - stats: numbers staff type in (stored in one SiteSetting per settingKey; a page edits only its fields,
 *   other pages' fields in the same setting are kept).
 * - live: numbers the website counts from the database itself (settings.live_counts), shown read-only.
 * - images: media slot keys (see SYSTEM_SLOTS in pages/MediaManager.tsx); an empty slot falls back to
 *   the image built into the website.
 * - lists: content managed on its own CMS page, with a live count from the dashboard summary.
 *
 * Keep this in step with the client: every settingKey/field here must be read by the page named.
 */

export interface StatField {
  key: string;
  label: string;
  hint?: string;
}

export interface StatGroup {
  settingKey: string;
  title: string;
  fields: StatField[];
}

export type LiveCountKey = "news" | "events" | "photos" | "videos" | "publications" | "stories" | "activeProgrammes";

export interface LiveStat {
  countKey: LiveCountKey;
  label: string;
}

/** Keys of the /admin/dashboard-summary response used for list counts. */
export type ListCountKey =
  | "totalNews"
  | "totalStories"
  | "totalMedia"
  | "totalPublications"
  | "totalCareers"
  | "totalPatients"
  | "totalMembers"
  | "totalApplications";

export interface PageList {
  label: string;
  to: string;
  countKey?: ListCountKey;
  permission?: string;
}

export type PageGroup = "Main" | "About" | "Programmes" | "Get Involved" | "Media";

export interface SitePage {
  id: string;
  title: string;
  route: string;
  group: PageGroup;
  summary: string;
  stats?: StatGroup[];
  live?: LiveStat[];
  images?: string[];
  lists?: PageList[];
  /** A dedicated editor shown on this page (e.g. the Contact page's offices). */
  editor?: "contactOffices" | "partners" | "annualReports" | "outcomes";
}

const IMPACT_FIELDS: StatField[] = [
  { key: "livesTouched", label: "Lives touched" },
  { key: "villagesReached", label: "Villages reached" },
  { key: "districtsCovered", label: "Districts covered" },
  { key: "ongoingPrograms", label: "Ongoing programmes" },
  { key: "volunteersCount", label: "Community volunteers" },
  { key: "partnersCount", label: "Partners & supporters" },
  { key: "yearsOfImpact", label: "Years of impact" },
  { key: "totalCumulativeImpact", label: "Total cumulative impact" },
];

const SECTOR_PAGES: Array<{ id: string; title: string; route: string; code: string }> = [
  { id: "education", title: "Education & Learning", route: "/programs/education", code: "EDU" },
  { id: "healthcare", title: "Healthcare & Well-being", route: "/programs/healthcare", code: "HLT" },
  { id: "women", title: "Women & Youth Empowerment", route: "/programs/women-empowerment", code: "WYE" },
  { id: "skills", title: "Skills, Livelihoods & Entrepreneurship", route: "/programs/skills-development", code: "SLE" },
  { id: "social-justice", title: "Social Justice & Legal Empowerment", route: "/programs/social-justice", code: "SJL" },
  { id: "agriculture", title: "Agriculture & Rural Livelihoods", route: "/programs/agriculture", code: "AGR" },
  { id: "environment", title: "Environment & Sustainable Development", route: "/programs/environment", code: "ENV" },
  { id: "relief", title: "Humanitarian Relief & Rehabilitation", route: "/programs/relief-and-rehabilitation", code: "HRR" },
];

/** Media slot key for a programme landing page's hero image (read by the client's landing page). */
export const programmeHeroSlot = (id: string) => `programme-${id}-hero`;

export const SITE_PAGES: SitePage[] = [
  {
    id: "home",
    title: "Home",
    route: "/",
    group: "Main",
    editor: "partners",
    summary: "Hero carousel, impact counters, programme pillars, gallery strip and latest news.",
    stats: [
      {
        settingKey: "homepage_stats",
        title: "Impact counters",
        fields: [
          { key: "livesTouched", label: "Lives touched" },
          { key: "healthCamps", label: "Health camps" },
          { key: "studentsSupported", label: "Students supported" },
          { key: "villagesReached", label: "Villages reached" },
          { key: "activePrograms", label: "Active programmes" },
          { key: "yearsOfService", label: "Years of service" },
        ],
      },
    ],
    images: [
      "hero-slide-1", "hero-slide-2", "hero-slide-3", "hero-slide-4",
      "cause-education", "cause-medical", "cause-women", "cause-agriculture", "cause-relief",
      "gallery-1", "gallery-2", "gallery-3", "gallery-4", "gallery-5", "gallery-6",
    ],
    lists: [
      { label: "Latest news & events", to: "/news", countKey: "totalNews" },
      { label: "Urgent patient appeals", to: "/patients", countKey: "totalPatients" },
    ],
  },
  {
    id: "about",
    title: "About & Leadership",
    route: "/about/leadership",
    group: "About",
    summary: "Board, leadership and team profiles.",
    lists: [{ label: "Leadership profiles", to: "/leadership" }],
  },
  {
    id: "about-overview",
    title: "About Us (overview)",
    route: "/about",
    group: "About",
    summary: "Who we are: the overview page. Brochure file: Site-wide › Organisation & Documents.",
  },
  {
    id: "objective-and-vision",
    title: "Objective & Vision",
    route: "/about/objective-and-vision",
    group: "About",
    summary: "The foundation's objectives, vision and mission.",
  },
  {
    id: "vision-2047",
    title: "Vision 2047",
    route: "/about/vision-2047",
    group: "About",
    summary: "The long-term roadmap.",
  },
  {
    id: "governance",
    title: "Governance & Transparency",
    route: "/about/governance",
    group: "About",
    summary: "How the foundation is governed. Policy texts: Site-wide › Policies.",
  },
  {
    id: "about-partners",
    title: "Partner & Sponsor (About)",
    route: "/about/partners",
    group: "About",
    summary: "Partnership overview under About.",
  },
  {
    id: "policies",
    title: "Policies directory",
    route: "/policies",
    group: "About",
    summary: "The list of all policies. Each policy's text and PDF: Site-wide › Policies. Compendium PDF: Organisation & Documents.",
  },
  {
    id: "legal-status",
    title: "Legal Status & Compliance",
    route: "/about/legal-status",
    group: "About",
    summary: "Registration, 12A/80G, CSR-1 and statutory reports.",
    lists: [
      { label: "Statutory reports", to: "/settings?tab=compliance" },
      { label: "Governance documents", to: "/publications", countKey: "totalPublications" },
    ],
  },
  {
    id: "community",
    title: "ISLAH Community",
    route: "/about/community",
    group: "About",
    summary: "Members, donors, partners and volunteers who agreed to be listed. Counts are taken from these lists.",
    lists: [
      { label: "Member directory", to: "/community/members", countKey: "totalMembers" },
      { label: "Donor directory", to: "/community/donors" },
      { label: "Partners & sponsors", to: "/community/partners" },
      { label: "Volunteers & mentors", to: "/community/volunteers" },
    ],
  },
  {
    id: "programmes",
    title: "Programmes Overview",
    route: "/programs",
    group: "Programmes",
    summary: "The eight work areas with a headline figure for each.",
    live: [{ countKey: "activeProgrammes", label: "Active published programmes" }],
    stats: [
      {
        settingKey: "sector_stats",
        title: "Work-area headline figures",
        fields: [
          { key: "educationChildren", label: "Education: children reached" },
          { key: "educationSchools", label: "Education: schools" },
          { key: "healthPeople", label: "Health: people treated" },
          { key: "healthCamps", label: "Health: camps" },
          { key: "womenEmpowered", label: "Women empowered" },
          { key: "selfHelpGroups", label: "Self-help groups" },
          { key: "youthTrained", label: "Youth trained" },
          { key: "treesPlanted", label: "Trees planted" },
          { key: "cleanWaterPoints", label: "Clean water points" },
          { key: "reliefFamilies", label: "Relief: families helped" },
        ],
      },
    ],
    lists: [{ label: "Initiatives & activities", to: "/programmes/initiatives" }],
  },
  ...SECTOR_PAGES.map(
    (s): SitePage => ({
      id: s.id,
      title: s.title,
      route: s.route,
      group: "Programmes",
      summary: `Landing page for ${s.title} (${s.code}).`,
      images: [programmeHeroSlot(s.id)],
      lists: [{ label: `${s.code} initiatives`, to: `/programmes/initiatives?sector=${s.code}` }],
    })
  ),
  {
    id: "get-involved",
    title: "Get Involved",
    route: "/get-involved",
    group: "Get Involved",
    summary: "Volunteer, mentor, membership, partner and sponsor forms. Submissions arrive in the CMS.",
    stats: [
      {
        settingKey: "getinvolved_stats",
        title: "Hero counters",
        fields: [
          { key: "lives", label: "Lives impacted" },
          { key: "villages", label: "Villages" },
          { key: "students", label: "Students" },
          { key: "volunteers", label: "Volunteers" },
        ],
      },
    ],
    lists: [
      { label: "Volunteer applications", to: "/volunteers/applications" },
      { label: "Mentor applications", to: "/volunteers/mentor-applications" },
      { label: "Membership applications", to: "/membership/applications" },
      { label: "Partner enquiries", to: "/partners/enquiries" },
      { label: "Sponsor enquiries", to: "/partners/sponsors-enquiries" },
    ],
  },
  {
    id: "volunteer",
    title: "Volunteer",
    route: "/volunteer",
    group: "Get Involved",
    summary: "Volunteer sign-up. Volunteer Handbook file: Site-wide › Organisation & Documents.",
  },
  {
    id: "membership",
    title: "Membership",
    route: "/membership",
    group: "Get Involved",
    summary: "Membership plans and sign-up.",
  },
  {
    id: "partner",
    title: "Partner With Us",
    route: "/partner",
    group: "Get Involved",
    summary: "Partnership enquiries.",
  },
  {
    id: "mentor",
    title: "Become a Mentor",
    route: "/mentor",
    group: "Get Involved",
    summary: "Mentor sign-up.",
  },
  {
    id: "sponsor",
    title: "Sponsor a Programme",
    route: "/sponsor",
    group: "Get Involved",
    summary: "Programme sponsorship.",
  },
  {
    id: "donate-and-support",
    title: "Donation & Support",
    route: "/donate-and-support",
    group: "Get Involved",
    summary: "Ways to give and support.",
  },
  {
    id: "donate",
    title: "Donate",
    route: "/donate",
    group: "Get Involved",
    summary: "Online donations. Every payment is recorded in Donations & Finance.",
    lists: [
      { label: "Donation management", to: "/finance" },
      { label: "Donation receipts", to: "/finance/receipts" },
    ],
  },
  {
    id: "careers",
    title: "Careers",
    route: "/careers",
    group: "Get Involved",
    summary: "Open positions and job applications.",
    lists: [{ label: "Job openings", to: "/careers", countKey: "totalCareers" }],
  },
  {
    id: "contact",
    title: "Contact",
    route: "/contact",
    group: "Main",
    summary: "Office cards, key contact people and the contact form. Main phone/email and social links are site-wide settings.",
    editor: "contactOffices",
    lists: [
      { label: "Main phone, email & social links", to: "/settings?tab=organization" },
      { label: "Messages sent from the contact form", to: "/applications" },
    ],
  },
  {
    id: "media-hub",
    title: "Media Hub",
    route: "/media",
    group: "Media",
    summary: "Entry page for news, stories, gallery, outcomes and reports.",
    live: [
      { countKey: "news", label: "News & bulletins" },
      { countKey: "photos", label: "Visual stories (photos)" },
    ],
    stats: [
      {
        settingKey: "media_hub_stats",
        title: "Counters",
        fields: [
          { key: "fieldEvents", label: "Field events" },
          { key: "livesReached", label: "Lives reached" },
        ],
      },
    ],
    images: ["media-hero"],
  },
  {
    id: "news",
    title: "News & Events",
    route: "/news-and-events",
    group: "Media",
    summary: "News, events and press releases. Upcoming events can also run in the top announcement bar.",
    live: [
      { countKey: "news", label: "Published items" },
      { countKey: "events", label: "Events" },
    ],
    lists: [
      { label: "News & events", to: "/news", countKey: "totalNews" },
      { label: "Announcement bar", to: "/settings?tab=announcements" },
    ],
  },
  {
    id: "gallery",
    title: "Gallery",
    route: "/media/gallery",
    group: "Media",
    summary: "Photo albums and videos.",
    live: [
      { countKey: "photos", label: "Field photos" },
      { countKey: "videos", label: "Video stories" },
    ],
    stats: [
      {
        settingKey: "gallery_stats",
        title: "Counters",
        fields: [{ key: "districtsCovered", label: "Districts covered" }],
      },
    ],
    images: ["media-gallery-hero"],
    lists: [{ label: "Albums & media library", to: "/media", countKey: "totalMedia" }],
  },
  {
    id: "stories",
    title: "Success Stories",
    route: "/media/success-stories",
    group: "Media",
    summary: "Beneficiary stories, quotes and impact metrics.",
    live: [{ countKey: "stories", label: "Stories" }],
    lists: [{ label: "Success stories", to: "/stories", countKey: "totalStories" }],
  },
  {
    id: "outcomes",
    editor: "outcomes",
    title: "Outcomes & Impact",
    route: "/media/outcomes",
    group: "Media",
    summary: "Overall impact figures, people reached by group and outcome areas.",
    stats: [
      { settingKey: "impact_stats", title: "Impact figures", fields: IMPACT_FIELDS },
      {
        settingKey: "demographic_stats",
        title: "People reached",
        fields: [
          { key: "childrenCount", label: "Children" },
          { key: "womenCount", label: "Women" },
          { key: "youthCount", label: "Youth" },
          { key: "seniorCitizensCount", label: "Senior citizens" },
        ],
      },
    ],
    images: [
      "media-outcomes-hero", "media-outcome-edu", "media-outcome-health", "media-outcome-women",
      "media-outcome-skills", "media-outcome-agri", "media-outcome-env", "media-outcome-comm",
    ],
  },
  {
    id: "annual-reports",
    editor: "annualReports",
    title: "Annual Reports",
    route: "/media/annual-reports",
    group: "Media",
    summary: "Annual reports and the impact ribbon (uses the Outcomes impact figures).",
    live: [{ countKey: "publications", label: "Public documents" }],
    images: ["media-annual-reports-hero"],
    lists: [{ label: "Reports & publications", to: "/publications", countKey: "totalPublications" }],
  },
];

export const PAGE_GROUPS: PageGroup[] = ["Main", "About", "Programmes", "Get Involved", "Media"];

export function findSitePage(id: string): SitePage | undefined {
  return SITE_PAGES.find((p) => p.id === id);
}
