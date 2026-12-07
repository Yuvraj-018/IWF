export type MemberCategory = "Blue" | "Yellow" | "Green" | "Orange";
export type MemberType = "Community Member" | "Contributing Member" | "Patron Member" | "Executive Member";
export type MemberStatus = "Active" | "Pending" | "Expired";

export interface MemberItem {
  id: string;
  name: string;
  category: MemberCategory;
  type: MemberType;
  district: string;
  state: string;
  status: MemberStatus;
  joinDate: string;
  validTill: string;
  avatarUrl?: string;
  profession?: string;
}

export type DonorTier = "Platinum" | "Gold" | "Silver" | "Recognised" | "Individual";
export type DonorType = "Corporate Donor" | "Individual Donor" | "Foundation Partner";

export interface DonorItem {
  id: string;
  name: string;
  tier: DonorTier;
  type: DonorType;
  causes: string[];
  sinceYear?: number;
  location: string;
  amountLabel?: string;
  description?: string;
  logoText?: string;
}

export type PartnerCategory =
  | "Strategic Partner"
  | "Corporate Partner"
  | "Financial Partner"
  | "Healthcare Partner"
  | "Technology Partner"
  | "CSR Partner"
  | "Development Partner";

export interface PartnerItem {
  id: string;
  name: string;
  category: PartnerCategory;
  focusArea: string;
  location: string;
  sinceYear?: number;
  description: string;
  badge: string;
  website?: string;
}

export type VolunteerRole = "Mentor" | "Volunteer";

export interface VolunteerItem {
  id: string;
  name: string;
  role: VolunteerRole;
  title: string;
  domain: string;
  location: string;
  bio: string;
  initials: string;
}

// ─────────────────────────────────────────────────────────────
// VALUES & COMMITMENTS
// ─────────────────────────────────────────────────────────────

export const SHARED_COMMITMENTS = [
  {
    title: "Integrity",
    desc: "Uncompromising ethical stewardship, open public accounting, and adherence to our founding moral code.",
    iconName: "ShieldCheck",
  },
  {
    title: "Inclusion",
    desc: "Leaving no community behind, regardless of gender, caste, socioeconomic background, or geography.",
    iconName: "Users",
  },
  {
    title: "Accountability",
    desc: "Audited financial transparency, real-time ground tracking, and verifiable impact milestones.",
    iconName: "FileCheck",
  },
  {
    title: "Collaboration",
    desc: "Uniting donors, volunteers, state agencies, and corporate partners for collective social action.",
    iconName: "Handshake",
  },
  {
    title: "Sustainability",
    desc: "Designing long-term interventions that foster self-reliance rather than perpetual dependence.",
    iconName: "Leaf",
  },
];

// ─────────────────────────────────────────────────────────────
// INSPIRATIONAL QUOTES (For pre-footer empty space filler)
// ─────────────────────────────────────────────────────────────

export interface QuoteBannerData {
  quote: string;
  author: string;
  role: string;
  bgTag: string;
}

export const INSPIRATIONAL_QUOTES: Record<string, QuoteBannerData> = {
  overview: {
    quote: "Stronger communities are built by people who care, contribute and collaborate.",
    author: "ISLAH Welfare Foundation",
    role: "Vision 2047 Statement",
    bgTag: "Community Collective",
  },
  members: {
    quote: "We cannot always build the future for our youth, but we can build our youth for the future.",
    author: "Franklin D. Roosevelt",
    role: "Inspiration for Community Action",
    bgTag: "Membership Impact",
  },
  donors: {
    quote: "A generous heart builds a stronger and more inclusive community. What we give in charity never decreases our wealth.",
    author: "ISLAH Philanthropic Charter",
    role: "Honoring Our Donors",
    bgTag: "Transparent Stewardship",
  },
  partners: {
    quote: "If you want to go fast, go alone. If you want to go far, go together.",
    author: "Grassroots Proverb",
    role: "Shared Vision for Transformation",
    bgTag: "Strategic Partnerships",
  },
  volunteers: {
    quote: "A little time, shared with purpose, can create lasting change in someone's life.",
    author: "ISLAH Volunteers Creed",
    role: "Empowering Rural Lives",
    bgTag: "Service & Dedication",
  },
};

