import { useEffect, useState } from "react";
import { apiRequest } from "@/services/apiClient";
import { useSiteSettings } from "@/hooks/useSiteSettings";

export interface CommunityCounts {
  members: number | null;
  donors: number;
  partners: number;
  volunteers: number;
}

// One request per page load, shared by every component that shows the counts.
let membersTotalPromise: Promise<number | null> | null = null;
function fetchPublicMembersTotal(): Promise<number | null> {
  if (!membersTotalPromise) {
    membersTotalPromise = apiRequest<{ count?: number; pagination?: { total: number } }>("/members?page=1&limit=1")
      .then((res) => res.pagination?.total ?? res.count ?? null)
      .catch(() => {
        membersTotalPromise = null;
        return null;
      });
  }
  return membersTotalPromise;
}

/**
 * Real community numbers: active members who agreed to be listed (from the members API) and the
 * donors, partners and volunteers in the CMS community directory. No estimates or sample figures.
 */
export function useCommunityCounts(): CommunityCounts {
  const { communityDirectory } = useSiteSettings();
  const [members, setMembers] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPublicMembersTotal().then((n) => alive && setMembers(n));
    return () => {
      alive = false;
    };
  }, []);

  const listed = (communityDirectory || []).filter((d: any) => d?.isPublicConsent !== false);
  const countType = (type: string) => listed.filter((d: any) => d?.type === type).length;

  return {
    members,
    donors: countType("donor"),
    partners: countType("partner"),
    volunteers: listed.filter((d: any) => d?.type === "volunteer" || d?.type === "mentor").length,
  };
}

/** "12" for a real count; undefined while unknown or zero, so the badge is hidden. */
export const countLabel = (n: number | null | undefined) => (n && n > 0 ? String(n) : undefined);
