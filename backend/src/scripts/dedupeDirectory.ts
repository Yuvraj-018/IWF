/**
 * One-off cleanup: merge community-directory spotlight cards that belong to the same person.
 * Before the sync keyed cards by person, every donation and membership payment added its own card.
 *
 *   npx tsx src/scripts/dedupeDirectory.ts           # dry run: prints what would change
 *   npx tsx src/scripts/dedupeDirectory.ts --apply   # writes the merged list (old list is printed first)
 */
import "dotenv/config";
import mongoose from "mongoose";
import { SiteSetting } from "../models/SiteSetting.js";
import { Donation } from "../models/Donation.js";
import { Member } from "../models/Member.js";
import { directoryPersonKey } from "../services/directorySyncService.js";

const apply = process.argv.includes("--apply");

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const setting = await SiteSetting.findOne({ key: "community_directory" }).lean();
  const spotlight: any[] = (setting as any)?.data?.spotlight || [];

  const memberNos = spotlight.map((e) => e.memberNo).filter(Boolean);
  const receiptNos = spotlight.map((e) => e.receiptNo).filter(Boolean);
  const [members, donations, membersByReceipt] = await Promise.all([
    Member.find({ memberNo: { $in: memberNos } }).select("memberNo email phone").lean(),
    Donation.find({ receiptNo: { $in: receiptNos } }).select("receiptNo email phone").lean(),
    Member.find({ receiptNo: { $in: receiptNos } }).select("receiptNo email phone").lean(),
  ]);
  const byMemberNo = new Map(members.map((m: any) => [m.memberNo, m]));
  const byReceipt = new Map([...membersByReceipt, ...donations].map((d: any) => [d.receiptNo, d]));

  const keyOf = (e: any) => {
    if (e.personKey) return e.personKey;
    if (e.type !== "member" && e.type !== "donor") return undefined;
    const who: any = (e.memberNo && byMemberNo.get(e.memberNo)) || (e.receiptNo && byReceipt.get(e.receiptNo));
    return who ? directoryPersonKey(who.email, who.phone) : undefined;
  };

  // The list is newest first, so the first card seen for a person is their latest one.
  const merged: any[] = [];
  const slotByKey = new Map<string, number>();
  const groups = new Map<string, any[]>();
  for (const entry of spotlight) {
    const personKey = keyOf(entry);
    if (!personKey) { merged.push(entry); continue; }
    groups.set(personKey, [...(groups.get(personKey) || []), entry]);
    const slot = slotByKey.get(personKey);
    if (slot === undefined) {
      slotByKey.set(personKey, merged.length);
      merged.push({ ...entry, personKey });
    } else if (merged[slot].type === "donor" && entry.type === "member") {
      merged[slot] = { ...entry, personKey }; // a member card wins over a donor card
    }
  }
  for (const [personKey, entries] of groups) {
    const card = merged[slotByKey.get(personKey)!];
    const donorCards = entries.filter((e) => e.type === "donor");
    if (donorCards.length) card.donationCount = donorCards.length;
    const causes = new Set(donorCards.map((e) => e.category).filter(Boolean));
    if (card.type === "donor" && causes.size > 1) {
      card.role = "Multiple Programme Areas Supporter";
      card.category = "Multiple Programme Areas";
    }
  }

  console.log(`Cards: ${spotlight.length} -> ${merged.length}`);
  for (const [, entries] of groups) {
    if (entries.length > 1) console.log(`  merged ${entries.length} cards for ${entries[0].name}: ${entries.map((e) => e.type).join(", ")}`);
  }
  if (apply && merged.length !== spotlight.length) {
    console.log("Previous list (keep to restore):\n" + JSON.stringify(spotlight));
    await SiteSetting.updateOne({ key: "community_directory" }, { $set: { "data.spotlight": merged } });
    console.log("Applied.");
  } else if (!apply) {
    console.log("Dry run; pass --apply to write.");
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
