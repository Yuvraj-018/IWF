/**
 * Donor recognition levels, by the largest single donation so far.
 * Must match client/src/components/documents/donorTier.ts.
 */
const LEVELS = [
  { level: "Platinum", min: 50_000 },
  { level: "Gold", min: 20_000 },
  { level: "Silver", min: 5_000 },
  { level: "General", min: 0 },
] as const;

export type DonorLevel = (typeof LEVELS)[number]["level"];

export function donorLevelFor(amount: number): DonorLevel {
  return LEVELS.find((l) => amount >= l.min)?.level ?? "General";
}
