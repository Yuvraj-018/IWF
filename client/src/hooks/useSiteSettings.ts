import { useState, useEffect } from "react";
import { fetchSiteSettings, type SiteSettingsData } from "@/services/settingsService";
import { CONTACT_DETAILS } from "@/content/siteContent";
import { applyOrgProfile, buildOrg } from "@/components/documents/orgDetails";
import { applySiteDocuments, DEFAULT_DOCUMENTS, type SiteDocumentKey } from "@/content/siteDocuments";
import { applyImpactFigures } from "@/content/impactFigures";

export const DEFAULT_SOCIAL_LINKS = {
  facebook: "https://www.facebook.com/islahindia/",
  twitter: "https://x.com/islahindia/",
  instagram: "https://www.instagram.com/islahindia/",
  linkedin: "https://www.linkedin.com/in/islahindia/",
  youtube: "https://www.youtube.com/channel/UC5sty9L25QQwC89JwGmEIVw/",
  whatsapp: "https://wa.me/919811861633",
};

export function useSiteSettings() {
  // Numbers come only from the CMS (saved settings) or from live database counts. Nothing is
  // invented here: a figure that has not been entered is simply not shown.
  const [settings, setSettings] = useState<SiteSettingsData>({
    social_links: DEFAULT_SOCIAL_LINKS,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchSiteSettings()
      .then((data) => {
        if (data) {
          // Shared by receipts/brochures generated outside React.
          applyOrgProfile(data.org_profile, data.contact_info, data.contact_offices?.offices);
          applySiteDocuments(data.site_documents);
        }
        if (mounted && data) {
          setSettings((prev) => ({
            ...prev,
            // Linked figures: the master Impact Figures fill every page field of the same kind.
            ...applyImpactFigures(data),
            social_links: {
              ...DEFAULT_SOCIAL_LINKS,
              ...(data.social_links || {}),
            },
          }));
        }
      })
      .catch((err) => {
        console.warn("Could not load dynamic settings, using defaults:", err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return {
    settings,
    loading,
    /** Legal & contact details (CMS › Organisation & Documents), with built-in values until loaded. */
    org: buildOrg(settings.org_profile, settings.contact_info, settings.contact_offices?.offices),
    /** URL of a downloadable document (CMS › Organisation & Documents). */
    docUrl: (key: SiteDocumentKey): string => settings.site_documents?.[key]?.url || DEFAULT_DOCUMENTS[key],
    /** A master impact figure (CMS › Impact Figures), or the fallback when none is saved. */
    figure: (id: string, fallback = ""): string => {
      const v = (settings as { impact_figures?: Record<string, string> }).impact_figures?.[id];
      return v && String(v).trim() ? String(v).trim() : fallback;
    },
    homepageStats: settings.homepage_stats || {},
    socialLinks: { ...DEFAULT_SOCIAL_LINKS, ...(settings.social_links || {}) },
    leadershipData: settings.leadership_data,
    statutoryReports: settings.statutory_reports?.reports,
    communityDirectory: settings.community_directory?.spotlight,
    mediaHubStats: settings.media_hub_stats || {},
    galleryStats: settings.gallery_stats || {},
    liveCounts: settings.live_counts || {},
    annualReportsData: settings.annual_reports_data,
    impactStats: settings.impact_stats,
    demographics: settings.demographic_stats,
    sectorStats: settings.sector_stats,
    outcomesSettings: settings.outcomes_settings,
    contactOffices: settings.contact_offices?.offices || [],
    contactPersons: settings.contact_offices?.persons || [],
    // Main phone/email from the CMS; the organisation's known details until they load.
    contactDetails: {
      phone: settings.contact_info?.primaryPhone?.trim() || CONTACT_DETAILS.phone,
      email: settings.contact_info?.primaryEmail?.trim() || CONTACT_DETAILS.email,
    },
  };
}

