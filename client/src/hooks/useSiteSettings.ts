import { useState, useEffect } from "react";
import { fetchSiteSettings, type SiteSettingsData } from "@/services/settingsService";
import { CONTACT_DETAILS } from "@/content/siteContent";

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
        if (mounted && data) {
          setSettings((prev) => ({
            ...prev,
            ...data,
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

