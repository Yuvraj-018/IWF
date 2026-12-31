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

export type PageGroup = "Main" | "About" | "Programmes" | "Programme pages" | "Get Involved" | "Media";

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
  /** Downloadable files the page links to (keys from siteDocuments.ts). */
  documents?: string[];
  /** A dedicated editor shown on this page (e.g. the Contact page's offices). */
  editor?: "contactOffices" | "partners" | "annualReports" | "outcomes" | "legalStatus" | "policies";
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

/** Pages with no lists or counters of their own: their text and photos are edited on the page itself. */
const TEXT_PAGES: Array<[route: string, group: PageGroup, title?: string]> = [
  ["/programs/agriculture/farmer-livelihood", "Programme pages"],
  ["/programs/agriculture/farmer-training", "Programme pages"],
  ["/programs/agriculture/organic-farming", "Programme pages"],
  ["/programs/agriculture/sustainable-agriculture", "Programme pages"],
  ["/programs/agriculture/water-conservation", "Programme pages"],
  ["/programs/education/academic-pathways-talent-development", "Programme pages"],
  ["/programs/education/career-guidance", "Programme pages"],
  ["/programs/education/cilc", "Programme pages"],
  ["/programs/education/coaching-centre", "Programme pages"],
  ["/programs/education/community-learning-centre", "Programme pages"],
  ["/programs/education/erawin-public-school", "Programme pages"],
  ["/programs/education/jisns-journal", "Programme pages"],
  ["/programs/education/knowledge-research-publication", "Programme pages"],
  ["/programs/education/primary-school", "Programme pages"],
  ["/programs/education/rats", "Programme pages"],
  ["/programs/education/scholarships", "Programme pages"],
  ["/programs/education/school-kit-distribution", "Programme pages"],
  ["/programs/education/school-kit-learning-support", "Programme pages"],
  ["/programs/education/technical-institute", "Programme pages"],
  ["/programs/education/technical-vocational-training", "Programme pages"],
  ["/programs/education/vocational-training-institute", "Programme pages"],
  ["/programs/entrepreneur-development", "Programme pages"],
  ["/programs/environment/climate-change-awareness", "Programme pages"],
  ["/programs/environment/environmental-awareness", "Programme pages"],
  ["/programs/environment/green-village-clean-community", "Programme pages"],
  ["/programs/environment/plastic-free-communities", "Programme pages"],
  ["/programs/environment/sustainable-agriculture", "Programme pages"],
  ["/programs/environment/sustainable-rural-development", "Programme pages"],
  ["/programs/environment/tree-plantation-green-village", "Programme pages"],
  ["/programs/environment/tree-plantation-greening", "Programme pages"],
  ["/programs/healthcare/cervical-cancer", "Programme pages"],
  ["/programs/healthcare/critical-life-support", "Programme pages"],
  ["/programs/healthcare/diabetes-prevention", "Programme pages"],
  ["/programs/healthcare/health-checkup-camps", "Programme pages"],
  ["/programs/healthcare/medical-aid", "Programme pages"],
  ["/programs/healthcare/menstrual-hygiene", "Programme pages"],
  ["/programs/healthcare/rural-ambulance", "Programme pages"],
  ["/programs/healthcare/wellness-centres", "Programme pages"],
  ["/programs/relief-and-rehabilitation/disaster-response", "Programme pages"],
  ["/programs/relief-and-rehabilitation/emergency-disaster-response", "Programme pages"],
  ["/programs/relief-and-rehabilitation/food-nutrition", "Programme pages"],
  ["/programs/relief-and-rehabilitation/housing-necessities", "Programme pages"],
  ["/programs/relief-and-rehabilitation/livelihood-recovery-rehabilitation", "Programme pages"],
  ["/programs/relief-and-rehabilitation/marriage-assistance", "Programme pages"],
  ["/programs/relief-and-rehabilitation/seasonal-disaster-relief", "Programme pages"],
  ["/programs/relief-and-rehabilitation/seasonal-relief", "Programme pages"],
  ["/programs/relief-and-rehabilitation/shelter-clothing-necessities", "Programme pages"],
  ["/programs/relief-and-rehabilitation/widows-orphans", "Programme pages"],
  ["/programs/skills-development/community-skill-centre", "Programme pages"],
  ["/programs/skills-development/livelihood-development", "Programme pages"],
  ["/programs/skills-development/micro-enterprise-support", "Programme pages"],
  ["/programs/skills-development/rural-entrepreneurship", "Programme pages"],
  ["/programs/skills-development/skills-employability", "Programme pages"],
  ["/programs/skills-development/vocational-training-workshops", "Programme pages"],
  ["/programs/social-justice/grievance-accountability", "Programme pages"],
  ["/programs/social-justice/legal-literacy-rights-awareness", "Programme pages"],
  ["/programs/social-justice/public-interest-strategic-litigation", "Programme pages"],
  ["/programs/social-justice/social-justice-legal-action", "Programme pages"],
  ["/programs/women-empowerment/financial-literacy", "Programme pages"],
  ["/programs/women-empowerment/gender-equality", "Programme pages"],
  ["/programs/women-empowerment/rural-women-entrepreneurship", "Programme pages"],
  ["/programs/women-empowerment/self-help-groups", "Programme pages"],
  ["/programs/women-empowerment/widows-vulnerable-women", "Programme pages"],
  ["/programs/women-empowerment/women-skill-livelihood", "Programme pages"],
  ["/programs/women-empowerment/womens-rights", "Programme pages"],
  ["/programs/women-empowerment/youth-career-entrepreneurship", "Programme pages"],
  ["/campaign", "Programmes", "Campaigns"],
  ["/campaign/shiksha-na-ruke", "Programme pages", "Campaign: Shiksha Na Ruke"],
  ["/campaign/har-pal-anmol-hai", "Programme pages", "Campaign: Har Pal Anmol Hai"],
  ["/campaign/pari-ki-udaan", "Programme pages", "Campaign: Pari Ki Udaan"],
  ["/campaign/swabhimaan", "Programme pages", "Campaign: Swabhimaan"],
  ["/campaign/taiyyari-kal-ki", "Programme pages", "Campaign: Taiyyari Kal Ki"],
  // "*": opened with a published patient; its wording is shared by every patient page.
  ["/patients/*", "Programmes", "Patient appeal pages"],
  ["/media/latest-updates", "Media", "Latest Updates"],
  ["/media/press-releases", "Media", "Press Releases"],
  ["/media/impact-statistics", "Media", "Impact Statistics"],
  ["/verify", "Main", "Verify a Document"],
  ["/my-account", "Main", "My Account"],
];
const titleFromRoute = (route: string) => {
  const words = route.split("/").pop()!.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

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
    documents: ["focus-areas"],
    title: "About Us (overview)",
    route: "/about",
    group: "About",
    summary: "Who we are: the overview page.",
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
    editor: "policies",
    documents: ["policies-compendium", "annual-report-latest", "fundraising-guide"],
    title: "Policies directory",
    route: "/policies",
    group: "About",
    summary: "Every policy: its text, effective date and PDF, and the complete compendium.",
  },
  {
    id: "legal-status",
    title: "Legal Status & Compliance",
    route: "/about/legal-status",
    group: "About",
    summary: "Registration, 12A/80G, CSR-1 and statutory reports.",
    editor: "legalStatus",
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
          { key: "healthPeople", label: "Health: people treated" },
          { key: "womenEmpowered", label: "Women empowered" },
          { key: "youthTrained", label: "Youth trained" },
          { key: "farmersSupported", label: "Farmers supported" },
          { key: "treesPlanted", label: "Trees planted" },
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
    documents: ["get-involved-handbook"],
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
    documents: ["volunteer-handbook"],
    title: "Volunteer",
    route: "/volunteer",
    group: "Get Involved",
    summary: "Volunteer sign-up and the volunteer handbook.",
  },
  {
    id: "membership",
    documents: ["membership-handbook"],
    title: "Membership",
    route: "/membership",
    group: "Get Involved",
    summary: "Membership plans and sign-up.",
  },
  {
    id: "partner",
    documents: ["partner-brochure"],
    title: "Partner With Us",
    route: "/partner",
    group: "Get Involved",
    summary: "Partnership enquiries.",
  },
  {
    id: "mentor",
    documents: ["mentor-handbook"],
    title: "Become a Mentor",
    route: "/mentor",
    group: "Get Involved",
    summary: "Mentor sign-up.",
  },
  {
    id: "sponsor",
    documents: ["sponsor-brochure"],
    title: "Sponsor a Programme",
    route: "/sponsor",
    group: "Get Involved",
    summary: "Programme sponsorship.",
  },
  {
    id: "donate-and-support",
    documents: ["support-options-brochure"],
    title: "Donation & Support",
    route: "/donate-and-support",
    group: "Get Involved",
    summary: "Ways to give and support.",
  },
  {
    id: "donate",
    documents: ["banking-details"],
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
      { label: "Messages sent from the contact form", to: "/applications?tab=contact_inquiries" },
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
    summary: "Beneficiary stories. The lives, villages and years figures come from Outcomes & Impact; the video button from Gallery & Media Library > Videos.",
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
  ...TEXT_PAGES.map(
    ([route, group, title]): SitePage => ({
      id: route.replace(/^\/|\/\*$/g, "").replace(/\//g, "-"),
      title: title || titleFromRoute(route),
      route,
      group,
      summary: "Text and photos of this page.",
    })
  ),
];

export const PAGE_GROUPS: PageGroup[] = ["Main", "About", "Programmes", "Programme pages", "Get Involved", "Media"];

export function findSitePage(id: string): SitePage | undefined {
  return SITE_PAGES.find((p) => p.id === id);
}
