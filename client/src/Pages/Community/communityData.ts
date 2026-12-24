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

