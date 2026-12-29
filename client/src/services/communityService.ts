import { apiRequest } from "./apiClient";

export type CommunityRole = "member" | "donor" | "partner" | "volunteer" | "mentor";

interface ServiceRecord {
  areas: string[];
  since: string;
}

/** One person or organisation on the community pages. Someone who is a member and a donor has both roles. */
export interface CommunityPerson {
  id: string;
  name: string;
  roles: CommunityRole[];
  anonymous?: boolean;
  organisation?: boolean;
  location?: string;
  avatar?: string;
  title?: string;
  category?: string;
  bio?: string;
  website?: string;
  member?: { memberNo?: string; category: string; since?: string; validTill?: string };
  donor?: { donations: number; level?: string; causes: string[]; since?: string };
  /** Approved volunteer or mentor, together and for each role. */
  service?: ServiceRecord & { volunteer?: ServiceRecord; mentor?: ServiceRecord };
}

export interface CommunityCounts {
  total: number;
  members: number;
  donors: number;
  partners: number;
  volunteers: number;
}

export interface CommunityDirectory {
  people: CommunityPerson[];
  counts: CommunityCounts;
}

export async function getCommunityDirectory(): Promise<CommunityDirectory> {
  const res = await apiRequest<{ data: CommunityPerson[]; counts: CommunityCounts }>("/community/directory");
  return { people: res.data || [], counts: res.counts };
}
