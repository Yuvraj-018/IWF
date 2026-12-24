import { apiRequest } from "./apiClient";
import { clientCache } from "./cacheService";

export interface ContactOffice {
  id: string;
  badge: string;
  city: string;
  role: string;
  address: string;
  inCharge: string;
  phone: string;
  email: string;
  timing: string;
  mapUrl: string;
  color: string;
}
export interface ContactPersonItem {
  id: string;
  name: string;
  title: string;
  phone: string;
  email: string;
  color: string;
  /** Portrait uploaded in the CMS; initials are shown without one. */
  photoUrl?: string;
}

export interface SiteSettingsData {
  /** Contact page offices and key contact people (CMS → Website Pages → Contact). */
  contact_offices?: { offices?: ContactOffice[]; persons?: ContactPersonItem[] };
  /** Legal & registration details (CMS › Organisation & Documents). */
  org_profile?: import("@/components/documents/orgDetails").SavedOrgProfile;
  /** Legal Status page: section text, cards in order (CMS › Website Pages › Legal Status & Compliance). */
  legal_page?: {
    heading?: string;
    subheading?: string;
    cards?: Array<{ id: string; title?: string; code?: string; note?: string; verified?: boolean; hidden?: boolean }>;
  };
  /** Policies directory: compendium text and card titles/descriptions by policy (CMS › Website Pages › Policies). */
  policies_page?: { compendiumText?: string; items?: Record<string, { title?: string; desc?: string }> };
  /** Page banner text edited in the CMS, by page address (e.g. "/get-involved"). */
  page_headings?: Record<string, { badge?: string; title?: string; description?: string }>;
  /** Downloadable files by key (CMS › Organisation & Documents). */
  site_documents?: Record<string, { url?: string; title?: string }>;
  /** Counted by the backend from the database (news, photos...), never typed in. */
  live_counts?: {
    news?: number;
    events?: number;
    photos?: number;
    videos?: number;
    publications?: number;
    stories?: number;
    activeProgrammes?: number;
  };
  impact_stats?: {
    livesTouched?: string;
    villagesReached?: string;
    districtsCovered?: string;
    ongoingPrograms?: string;
    volunteersCount?: string;
    partnersCount?: string;
    yearsOfImpact?: string;
    totalCumulativeImpact?: string;
  };
  homepage_stats?: {
    livesTouched?: string;
    healthCamps?: string;
    studentsSupported?: string;
    villagesReached?: string;
    activePrograms?: string;
    yearsOfService?: string;
    heroBeneficiaries?: string;
  };
  getinvolved_stats?: {
    lives?: string;
    villages?: string;
    students?: string;
    volunteers?: string;
  };
  featured_causes_stats?: {
    educationTarget?: string;
    educationRaised?: string;
    healthcareTarget?: string;
    healthcareRaised?: string;
    livelihoodTarget?: string;
    livelihoodRaised?: string;
    washTarget?: string;
    washRaised?: string;
  };
  demographic_stats?: {
    childrenCount?: string;
    womenCount?: string;
    youthCount?: string;
    seniorCitizensCount?: string;
    womenPercentage?: string;
    childrenPercentage?: string;
    elderlyPercentage?: string;
    ruralPercentage?: string;
    semiUrbanPercentage?: string;
  };
  sector_stats?: Record<string, string>;
  contact_info?: {
    primaryPhone?: string;
    helplinePhone?: string;
    whatsappNumber?: string;
    primaryEmail?: string;
    emergencyEmail?: string;
    darbhangaOffice?: string;
    delhiOffice?: string;
  };
  media_hub_stats?: {
    fieldEvents?: string;
    newsBulletins?: string;
    livesReached?: string;
    publications?: string;
    visualStories?: string;
  };
  gallery_stats?: {
    fieldPhotos?: string;
    videoStories?: string;
    districtsCovered?: string;
    realImpact?: string;
  };
  annual_reports_data?: {
    statsRibbon?: {
      livesImpacted?: string;
      villagesCovered?: string;
      ongoingPrograms?: string;
      partnersSupporters?: string;
      yearsOfImpact?: string;
    };
    sidebar?: {
      highlightsTitle?: string;
      highlights?: Array<{ title: string; desc: string }>;
      aboutTitle?: string;
      aboutText?: string;
    };
    reports?: Array<{
      id: string;
      year: string;
      title: string;
      summary: string;
      cover?: string;
      fileSize: string;
      pdfUrl: string;
    }>;
  };
  outcomes_settings?: {
    totalCumulativeImpact?: string;
    growthNote?: string;
    beneficiaryQuote?: string;
    quoteText?: string;
    quoteAuthor?: string;
    reach?: {
      villages?: string;
      districts?: string;
      states?: string;
      stateList?: string[];
    };
    growthHistory?: Array<{
      year: string;
      value: string;
      num?: number;
      heightPct: number;
    }>;
    themes?: Array<{
      name: string;
      count: string;
      percentage: number;
      color: string;
    }>;
    keyAreas?: Array<{
      title: string;
      achievements: string[];
    }>;
  };
  social_links?: {
    facebook?: string;
    twitter?: string;
    instagram?: string;
    linkedin?: string;
    youtube?: string;
    whatsapp?: string;
  };
  statutory_reports?: {
    reports?: Array<{
      id: string;
      title: string;
      year: string;
      status: string;
      fileUrl: string;
      fileSize?: string;
    }>;
  };
  leadership_data?: {
    trustees?: Array<{
      id: string;
      sno: number;
      name: string;
      designation: string;
      portfolio: string;
      email?: string;
      badgeColor?: string;
      gender?: "male" | "female";
      image?: string;
    }>;
    executive?: Array<{
      id: string;
      sno: number;
      name: string;
      designation: string;
      portfolio: string;
      email?: string;
      gender?: "male" | "female";
      image?: string;
    }>;
    advisory?: Array<{
      id: string;
      sno: number;
      name: string;
      expertise: string;
      focus: string;
      gender?: "male" | "female";
      image?: string;
    }>;
    field?: Array<{
      id: string;
      sno: number;
      name: string;
      designation: string;
      focus: string;
      gender?: "male" | "female";
      image?: string;
    }>;
  };
  community_directory?: {
    spotlight?: Array<{
      id: string;
      name: string;
      role: string;
      type: "member" | "donor" | "partner" | "volunteer" | "mentor";
      location: string;
      avatar?: string;
      category?: string;
      bio?: string;
      organization?: string;
      isPublicConsent: boolean;
    }>;
    members?: Array<{
      id: string;
      name: string;
      category: any;
      type: any;
      district: string;
      state: string;
      status: any;
      joinDate: string;
      validTill: string;
      profession?: string;
    }>;
    donors?: Array<{
      id: string;
      name: string;
      tier: any;
      type: any;
      causes: string[];
      sinceYear: number;
      location: string;
      amountLabel?: string;
      description?: string;
      logoText?: string;
    }>;
    partners?: Array<{
      id: string;
      name: string;
      category: any;
      focusArea: string;
      location: string;
      sinceYear: number;
      description: string;
      badge: string;
    }>;
    volunteers?: Array<{
      id: string;
      name: string;
      role: any;
      title: string;
      domain: string;
      location: string;
      bio: string;
      initials: string;
    }>;
  };
  announcements?: { items?: SiteAnnouncement[] };
}

export interface SiteAnnouncement {
  text: string;
  link?: string;
  startsAt?: string;
  endsAt?: string;
  active?: boolean;
  priority?: number;
}

export interface GetSettingsResponse {
  success: boolean;
  data: SiteSettingsData;
}

// One shared request per page view: the header ticker, footer and page body all read settings.
// The backend already caches /settings for 3 minutes, so a 30s memo here is never staler.
let settingsMemo: { at: number; promise: Promise<SiteSettingsData> } | null = null;
const SETTINGS_MEMO_MS = 30_000;

export async function fetchSiteSettings(forceRefresh = false): Promise<SiteSettingsData> {
  if (!forceRefresh && settingsMemo && Date.now() - settingsMemo.at < SETTINGS_MEMO_MS) {
    return settingsMemo.promise;
  }
  const promise = clientCache.wrap<SiteSettingsData>(
    "site_settings",
    async () => {
      try {
        const res = await apiRequest<GetSettingsResponse>("/settings");
        if (res && res.success && res.data) {
          return res.data;
        }
      } catch (err) {
        console.warn("Failed to fetch dynamic site settings from backend, using defaults:", err);
      }
      settingsMemo = null; // do not keep a failed load
      return {};
    },
    { ttlMs: 1000, forceRefresh, tag: "settings" }
  );
  settingsMemo = { at: Date.now(), promise };
  return promise;
}


/** A policy page as edited in the CMS (Site-wide › Policies). */
export interface EditedPolicy {
  title?: string;
  subtitle?: string;
  effectiveDate?: string;
  pdfUrl?: string;
  sections?: { heading: string; body: string[] }[];
}

/** Setting key of a policy; keep in step with keyOf in cms/src/pages/settings/PoliciesEditor.tsx. */
export const policySettingKey = (slug: string) => `policy_${slug.replace(/-/g, "_")}`;

/**
 * The CMS version of one policy, or null when it was never edited (or was reset).
 * Policies are not in the main settings list, so each policy page asks for its own.
 */
export async function fetchEditedPolicy(slug: string): Promise<EditedPolicy | null> {
  try {
    const res = await apiRequest<{ success: boolean; data?: any }>(`/settings/${policySettingKey(slug)}`);
    const d = res?.data;
    // For a key with no record the API answers with an (empty) map instead of the data.
    if (!res?.success || !d || typeof d !== "object" || !(d.title || d.sections?.length)) return null;
    return d as EditedPolicy;
  } catch {
    return null;
  }
}
