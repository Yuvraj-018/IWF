import crypto from "crypto";
import { donorLevelFor, type DonorLevel } from "../config/donorLevels.js";
import { Application } from "../models/Application.js";
import { Donation } from "../models/Donation.js";
import { Member } from "../models/Member.js";
import { SiteSetting } from "../models/SiteSetting.js";
import {
  COUNTED_DONATIONS,
  applicationVisibility, isOrganisationApplication,
  clearCopiedCardHide,
  donationPersonName,
  donationVisibility,
  isOrganisationMember,
  memberVisibility,
  realEmail,
  realPhone,
} from "./accountService.js";
import { expiryYearMonth } from "../utils/dateUtils.js";

/**
 * The people on the community pages, worked out from the membership, donation and approved volunteer,
 * mentor, partner and sponsor records each time, so the lists and the counts always agree and a person with
 * several roles is in each list. Cards staff add by hand come from the "community_directory" setting.
 */

export type Role = "member" | "donor" | "partner" | "volunteer" | "mentor";

interface ServiceRecord {
  areas: string[];
  since: string;
}

export interface CommunityPerson {
  id: string;
  name: string;
  roles: Role[];
  anonymous?: boolean;
  organisation?: boolean;
  location?: string;
  avatar?: string;
  /** Hand-made cards only. */
  title?: string;
  /** Hand-made cards, and "Partner" or "Sponsor" for an approved application. */
  category?: string;
  bio?: string;
  website?: string;
  manual?: boolean;
  member?: { memberNo?: string; category: string; since?: string; validTill?: string };
  donor?: { donations: number; level?: DonorLevel; causes: string[]; since?: string };
  /** Approved volunteer or mentor: the areas they chose and since when, together and for each role. */
  service?: ServiceRecord & { volunteer?: ServiceRecord; mentor?: ServiceRecord };
  /** Staff only. */
  hidden?: boolean;
  totalDonated?: number;
}

interface ManualCard {
  id: string;
  name: string;
  role?: string;
  type: Role;
  location?: string;
  category?: string;
  bio?: string;
  avatar?: string;
  isPublicConsent?: boolean;
  memberNo?: string;
  receiptNo?: string;
}

export interface DirectorySetting {
  spotlight?: ManualCard[];
  /** Ids of records whose person staff took off the public pages. */
  hidden?: string[];
}

interface Source {
  /** Record id, hashed: safe to publish and stable however people are grouped. */
  id: string;
  number?: string;
  kind: "member" | "donor" | "volunteer" | "mentor" | "partner" | "sponsor";
  group: "person" | "organisation" | "anonymous-person" | "anonymous-organisation";
  phone: string;
  email: string;
  at: Date;
  record: any;
}

const publicId = (recordId: unknown) => crypto.createHash("sha256").update(String(recordId)).digest("hex").slice(0, 16);
const known = (v: unknown) => {
  const s = String(v || "").trim();
  return s && s !== "Not Specified" ? s : "";
};
const place = (...parts: unknown[]) => [...new Set(parts.map(known).filter(Boolean))].join(", ");

/** Cards that were copied from a payment before the list was worked out live. */
export const isCopiedCard = (card: ManualCard) => Boolean(card.memberNo || card.receiptNo);

function toSources(members: any[], donations: any[], applications: any[]): Source[] {
  const groupOf = (organisation: boolean, anonymous: boolean) =>
    `${anonymous ? "anonymous-" : ""}${organisation ? "organisation" : "person"}` as Source["group"];
  return [
    ...members
      .filter((m) => memberVisibility(m) !== "private")
      .map((m) => ({
        id: publicId(m._id),
        number: m.memberNo,
        kind: "member" as const,
        group: groupOf(isOrganisationMember(m), memberVisibility(m) === "anonymous"),
        phone: realPhone(m.phone),
        email: realEmail(m.email),
        at: new Date(m.validFrom || m.createdAt),
        record: m,
      })),
    ...donations
      .filter((d) => donationVisibility(d) !== "private")
      .map((d) => ({
        id: publicId(d._id),
        number: d.receiptNo,
        kind: "donor" as const,
        group: groupOf(d.donorType === "Corporate", donationVisibility(d) === "anonymous"),
        phone: realPhone(d.phone),
        email: realEmail(d.email),
        at: new Date(d.createdAt),
        record: d,
      })),
    ...applications
      .filter((a) => applicationVisibility(a) !== "private")
      .map((a) => ({
        id: publicId(a._id),
        number: a.applicationId,
        kind: a.type as "volunteer" | "mentor" | "partner" | "sponsor",
        group: groupOf(isOrganisationApplication(a), applicationVisibility(a) === "anonymous"),
        phone: realPhone(a.phone),
        email: realEmail(a.email),
        at: new Date(a.approvedAt || a.updatedAt || a.createdAt),
        record: a,
      })),
  ];
}

/** Records of the same person: linked by mobile number or email, directly or through another record. */
function groupByPerson(sources: Source[]): Source[][] {
  const parent = sources.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const seen = new Map<string, number>();
  sources.forEach((s, i) => {
    for (const key of [s.phone && `${s.group}:p:${s.phone}`, s.email && `${s.group}:e:${s.email}`]) {
      if (!key) continue;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else parent[root(i)] = root(first);
    }
  });
  const groups = new Map<number, Source[]>();
  sources.forEach((s, i) => groups.set(root(i), [...(groups.get(root(i)) || []), s]));
  return [...groups.values()].map((g) => g.sort((a, b) => a.at.getTime() - b.at.getTime()));
}

/** Donations of the same donor together, oldest first, whatever they chose for the website. */
export function groupDonationsByDonor<T extends Record<string, any>>(donations: T[]): T[][] {
  const sources: Source[] = donations.map((d) => ({
    id: String(d._id),
    kind: "donor",
    group: d.donorType === "Corporate" ? "organisation" : "person",
    phone: realPhone(d.phone),
    email: realEmail(d.email),
    at: new Date(d.createdAt),
    record: d,
  }));
  return groupByPerson(sources).map((g) => g.map((s) => s.record as T));
}

const serviceRecord = (list: Source[]): ServiceRecord => ({
  areas: [...new Set(list.flatMap((s) => (s.record.selectedSectors || []).map(known)).filter(Boolean))] as string[],
  since: list[0].at.toISOString(),
});

function toPerson(group: Source[]): CommunityPerson & { latest: number } {
  const anonymous = group[0].group.startsWith("anonymous");
  const organisation = group[0].group.endsWith("organisation");
  const memberSource = group.filter((s) => s.kind === "member").pop();
  const gifts = group.filter((s) => s.kind === "donor").map((s) => s.record);
  const member = memberSource?.record;
  const service = group.filter((s) => s.kind === "volunteer" || s.kind === "mentor");
  const support = group.filter((s) => s.kind === "partner" || s.kind === "sponsor");
  const partner = support[support.length - 1]?.record;
  const roles: Role[] = [
    ...(member ? ["member" as const] : []),
    ...(gifts.length ? ["donor" as const] : []),
    ...(partner ? ["partner" as const] : []),
    ...(["volunteer", "mentor"] as const).filter((kind) => service.some((s) => s.kind === kind)),
  ];
  const person = {
    id: group[0].id,
    roles,
    ...(organisation ? { organisation } : {}),
    latest: group[group.length - 1].at.getTime(),
    totalDonated: gifts.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
  };

  if (anonymous) {
    // Nothing that could point to the person: no number, place, date or level.
    return {
      ...person,
      name: "Anonymous Supporter",
      anonymous,
      ...(member ? { member: { category: member.category } } : {}),
      ...(gifts.length ? { donor: { donations: gifts.length, causes: [] } } : {}),
    };
  }

  const last = gifts[gifts.length - 1];
  const chosen = (key: string) => known([...gifts].reverse().find((d) => known(d.metadata?.[key]))?.metadata?.[key]);
  const name = organisation
    ? chosen("displayOrgName") || member?.name || known(gifts[0]?.donorName) ||
      known(partner?.formData?.displayName) || known(partner?.organization) || "Partner organisation"
    : // A display name was once asked for separately; it holds until the person edits their name.
      member?.name || chosen("displayName") || gifts.map(donationPersonName).find(Boolean) || known(service[0]?.record.fullName) ||
      known(partner?.formData?.displayName) || known(partner?.fullName) || "Supporter";
  // The forms ask for the website once now. Older ones asked again for this page; an empty answer there meant "none".
  const website =
    partner?.formData?.displayWebsite === undefined ? withScheme(known(partner?.formData?.orgWebsite)) : known(partner.formData.displayWebsite);
  const till = member?.validTill && expiryYearMonth(new Date(member.validTill));

  return {
    ...person,
    name,
    location: member ? place(member.district, member.state) : place(last?.city, last?.state),
    avatar: known(member?.photoUrl) || (organisation ? "" : known(group.find((s) => s.record.formData?.profilePhotoUrl)?.record.formData.profilePhotoUrl)) || (organisation ? chosen("orgLogoUrl") : "") || known(gifts.find((d) => d.donorPhotoUrl)?.donorPhotoUrl) ||
      // The logo needs its own permission on the form.
      (partner?.formData?.logoConsent ? known(partner.formData.documents?.logoFile?.url) : "") || undefined,
    ...(partner
      ? {
          category: partner.type === "sponsor" ? "Sponsor" : "Partner",
          ...(known(partner.formData?.displayDescription) ? { bio: known(partner.formData.displayDescription).slice(0, 300) } : {}),
          ...(/^https?:\/\//i.test(website) ? { website } : {}),
        }
      : {}),
    ...(member
      ? {
          member: {
            memberNo: member.memberNo,
            category: member.category,
            since: new Date(member.validFrom || member.createdAt).toISOString(),
            ...(till ? { validTill: `${till.year}-${String(till.month + 1).padStart(2, "0")}` } : {}),
          },
        }
      : {}),
    ...(gifts.length
      ? {
          donor: {
            donations: gifts.length,
            level: donorLevelFor(Math.max(...gifts.map((d) => Number(d.amount) || 0))),
            causes: [...new Set(gifts.map((d) => known(d.financialType)).filter(Boolean))] as string[],
            since: new Date(gifts[0].createdAt).toISOString(),
          },
        }
      : {}),
    // The form asks about showing the name and the area, so the place is left out.
    ...(service.length
      ? {
          service: {
            ...serviceRecord(service),
            ...Object.fromEntries(
              (["volunteer", "mentor"] as const)
                .map((kind) => [kind, service.filter((s) => s.kind === kind)] as const)
                .filter(([, list]) => list.length)
                .map(([kind, list]) => [kind, serviceRecord(list)])
            ),
          },
        }
      : {}),
  };
}

/** Works the list out from the records. `forStaff` keeps hidden people (marked) and the totals. */
export function buildDirectory(
  members: any[],
  donations: any[],
  applications: any[],
  setting: DirectorySetting,
  forStaff = false
): CommunityPerson[] {
  const cards = setting.spotlight || [];
  const hiddenIds = new Set(setting.hidden || []);
  const hiddenNumbers = new Set(
    cards.filter((c) => isCopiedCard(c) && c.isPublicConsent === false).flatMap((c) => [c.memberNo, c.receiptNo])
  );
  const isHidden = (s: Source) => hiddenIds.has(s.id) || Boolean(s.number && hiddenNumbers.has(s.number));

  const people = groupByPerson(toSources(members, donations, applications))
    .map((group) => ({ ...toPerson(group), hidden: group.some(isHidden) }))
    .sort((a, b) => b.latest - a.latest)
    .map(({ latest: _latest, ...p }) => p);

  const manual = cards
    .filter((c) => !isCopiedCard(c))
    .map((c) => ({
      id: c.id,
      name: c.name,
      roles: [c.type],
      title: c.role,
      category: c.category,
      bio: c.bio,
      location: c.location,
      avatar: c.avatar || undefined,
      manual: true,
      hidden: c.isPublicConsent === false,
    }));

  // Staff may already have added a partner by hand: that card stays, and the partner is not listed twice.
  const byHand = new Set(manual.filter((c) => c.roles.includes("partner")).map((c) => c.name.trim().toLowerCase()));
  const listed = people.filter((p) => !(p.roles.length === 1 && p.roles[0] === "partner" && byHand.has(p.name.toLowerCase())));

  const all: CommunityPerson[] = [...listed, ...manual];
  if (forStaff) return all;
  return all.filter((p) => !p.hidden).map(({ hidden: _h, totalDonated: _t, ...p }) => p);
}

export function countRoles(people: CommunityPerson[]) {
  const visible = people.filter((p) => !p.hidden);
  const count = (...roles: Role[]) => visible.filter((p) => p.roles.some((r) => roles.includes(r))).length;
  return {
    total: visible.length,
    members: count("member"),
    donors: count("donor"),
    partners: count("partner"),
    volunteers: count("volunteer", "mentor"),
  };
}

export async function loadDirectorySetting(): Promise<DirectorySetting> {
  const doc: any = await SiteSetting.findOne({ key: "community_directory" }).lean();
  return doc?.data || {};
}

/** "example.org", as typed on a form, as a link. */
function withScheme(url: string): string {
  return url && !/^https?:\/\//i.test(url) ? `https://${url}` : url;
}

async function loadRecords(): Promise<[any[], any[], any[], DirectorySetting]> {
  return Promise.all([
    Member.find({ status: "Active", validTill: { $gte: new Date() } })
      .select("memberNo name category district state phone email photoUrl consentDisplay isPublicConsent validFrom validTill createdAt")
      .lean(),
    Donation.find(COUNTED_DONATIONS)
      .select(
        "receiptNo donorName donorType phone email city state financialType amount donorPhotoUrl isPublicConsent createdAt metadata.recognition metadata.fullName metadata.displayName metadata.displayOrgName metadata.orgLogoUrl"
      )
      .lean(),
    Application.find({ type: { $in: ["volunteer", "mentor", "partner", "sponsor"] }, status: "Approved" })
      .select(
        "applicationId type fullName organization phone email selectedSectors approvedAt createdAt updatedAt formData.recognition formData.ageGroup formData.partnerType formData.sponsorType formData.displayName formData.displayWebsite formData.orgWebsite formData.displayDescription formData.logoConsent formData.profilePhotoUrl formData.documents.logoFile"
      )
      .lean(),
    loadDirectorySetting(),
  ]);
}

export async function loadDirectory(forStaff = false): Promise<CommunityPerson[]> {
  return buildDirectory(...(await loadRecords()), forStaff);
}

/**
 * Staff: takes a member, donor, volunteer, mentor, partner or sponsor off the community pages, or puts them back. Returns their name, or null
 * when they are not in the list. Showing someone also clears a hide made on any of their other records.
 */
export async function setPersonHidden(id: string, hidden: boolean): Promise<string | null> {
  const [members, donations, applications] = await loadRecords();
  const group = groupByPerson(toSources(members, donations, applications)).find((g) => g.some((s) => s.id === id));
  if (!group) return null;
  await SiteSetting.updateOne(
    { key: "community_directory" },
    hidden ? { $addToSet: { "data.hidden": id } } : { $pull: { "data.hidden": { $in: group.map((s) => s.id) } } },
    { upsert: true }
  );
  const numbers = group.map((s) => s.number).filter(Boolean) as string[];
  if (!hidden && numbers.length) await clearCopiedCardHide(numbers);
  return toPerson(group).name;
}
