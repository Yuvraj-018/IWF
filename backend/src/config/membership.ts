/**
 * Membership pricing: the single source of truth on the server.
 * Must match client/src/components/membership/membershipConfig.ts (MEMBERSHIP_TIERS[*].amount).
 * Payments are checked against these prices, never against an amount sent by the browser.
 */
export const MEMBERSHIP_ANNUAL_FEES = {
  Blue: 2400,
  Yellow: 3600,
  Green: 5400,
  Orange: 9600,
} as const;

export type MembershipTier = keyof typeof MEMBERSHIP_ANNUAL_FEES;

export const MAX_MEMBERSHIP_YEARS = 10;

export function isMembershipTier(value: unknown): value is MembershipTier {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MEMBERSHIP_ANNUAL_FEES, value);
}

/** Whole years between 1 and MAX_MEMBERSHIP_YEARS, or null when the value is not one. */
export function parseMembershipYears(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_MEMBERSHIP_YEARS ? n : null;
}

/** Total payable for a tier and period, or null when the tier/period is invalid. */
export function expectedMembershipFee(tier: unknown, years: unknown): number | null {
  const y = parseMembershipYears(years);
  if (!isMembershipTier(tier) || y === null) return null;
  return MEMBERSHIP_ANNUAL_FEES[tier] * y;
}
