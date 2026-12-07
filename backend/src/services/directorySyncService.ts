import crypto from "crypto";
import { SiteSetting } from "../models/SiteSetting.js";

export interface SyncDirectoryEntryPayload {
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
  receiptNo?: string;
  certificateNo?: string;
  memberNo?: string;
  /** Used only to work out who the person is; never stored in the public directory. */
  email?: string;
  phone?: string;
}

type SpotlightEntry = Omit<SyncDirectoryEntryPayload, "email" | "phone"> & {
  /** One-way hash of the person's email or phone, so repeat payments update one card. */
  personKey?: string;
  donationCount?: number;
};

// Donations without an email are saved with the organisation's own inbox, which says nothing about the donor.
const PLACEHOLDER_EMAILS = new Set(["support@iwfindia.org"]);

export function directoryPersonKey(email?: string, phone?: string): string | undefined {
  const mail = (email || "").trim().toLowerCase();
  const digits = (phone || "").replace(/\D/g, "").slice(-10);
  const identity = mail && !PLACEHOLDER_EMAILS.has(mail) ? `e:${mail}` : digits.length === 10 ? `p:${digits}` : "";
  return identity ? crypto.createHash("sha256").update(identity).digest("hex").slice(0, 24) : undefined;
}

/**
 * Puts a verified donor or member into the community directory spotlight, one card per person.
 * A repeat donation updates the donor's existing card, and a member's card absorbs their donations
 * (membership is the closer relationship), so nobody appears more than once.
 */
export async function syncToCommunityDirectory(payload: SyncDirectoryEntryPayload): Promise<void> {
  try {
    const { email, phone, ...entry } = payload;
    const personKey = directoryPersonKey(email, phone);
    const setting = await SiteSetting.findOne({ key: "community_directory" }).lean();
    const spotlight: SpotlightEntry[] = (setting as any)?.data?.spotlight || [];

    const sameRecord = (item: SpotlightEntry) =>
      item.id === entry.id ||
      (entry.receiptNo && item.receiptNo === entry.receiptNo) ||
      (entry.memberNo && item.memberNo === entry.memberNo);
    const samePerson = (item: SpotlightEntry) =>
      Boolean(personKey) && item.personKey === personKey && (item.type === "member" || item.type === "donor");

    const index = spotlight.findIndex((item) => sameRecord(item) || samePerson(item));

    if (index < 0) {
      spotlight.unshift({ ...entry, personKey, ...(entry.type === "donor" ? { donationCount: 1 } : {}) });
    } else {
      const existing = spotlight[index];
      const repeatDonation = entry.type === "donor" && !sameRecord(existing);
      const donationCount = (existing.donationCount || (existing.type === "donor" ? 1 : 0)) + (repeatDonation ? 1 : 0);

      if (existing.type === "member" && entry.type === "donor") {
        // Keep the member card as it is; just remember they also donate.
        spotlight[index] = { ...existing, personKey: existing.personKey || personKey, donationCount };
      } else {
        spotlight[index] = {
          ...existing,
          ...entry,
          // Keep the card's id stable so links and CMS edits keep pointing at it.
          id: existing.type === entry.type ? existing.id : entry.id,
          personKey: personKey || existing.personKey,
          ...(donationCount ? { donationCount } : {}),
          ...(repeatDonation && existing.category && existing.category !== entry.category
            ? { role: "Multiple Programme Areas Supporter", category: "Multiple Programme Areas" }
            : {}),
        };
      }
      // Move the updated card to the front, as a new one would be.
      spotlight.unshift(...spotlight.splice(index, 1));
    }

    await SiteSetting.updateOne(
      { key: "community_directory" },
      { $set: { key: "community_directory", category: "general", "data.spotlight": spotlight } },
      { upsert: true }
    );
  } catch (err: any) {
    console.warn("⚠️ [DIRECTORY SYNC WARNING] Failed to sync to community directory:", err.message);
  }
}
