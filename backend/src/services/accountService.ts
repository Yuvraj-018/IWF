import type { Request } from "express";
import { Application, type IApplication } from "../models/Application.js";
import { Donation, type IDonation } from "../models/Donation.js";
import { Member, type IMember } from "../models/Member.js";
import { SiteSetting } from "../models/SiteSetting.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { phoneDigits, readDonorSession, readMemberSession } from "../utils/memberSession.js";

/**
 * One person, one name.
 *
 * A person is known by their mobile number, then by their email. The first donation or membership fixes
 * their name; every later form uses that name whatever is typed, and it changes only in My Account.
 * There is no separate account record: the membership, or the first donation, is the account.
 * Organisations are left out: one contact person may pay for several of them.
 */

export type Visibility = "public" | "anonymous" | "private";

// Donations without an email or mobile number were saved with these stand-ins, which say nothing about the donor.
const PLACEHOLDER_EMAILS = new Set([
  "support@iwfindia.org",
  "offline-donor@islahwelfare.org",
  "direct-deposit@islahwelfare.org",
  "direct-bank@islahwelfare.org",
  "donor@islahwelfare.org",
]);
const PLACEHOLDER_PHONE = /^(\d)\1{9}$/;
const PLACEHOLDER_NAMES = new Set(["supporter", "anonymous donor", "anonymous supporter", "anonymous"]);
const MASK = "•";

export function realEmail(email: unknown): string {
  const clean = String(email || "").trim().toLowerCase();
  return clean.includes("@") && !PLACEHOLDER_EMAILS.has(clean) ? clean : "";
}

export function realPhone(phone: unknown): string {
  const digits = phoneDigits(String(phone || ""));
  return digits.length === 10 && !PLACEHOLDER_PHONE.test(digits) ? digits : "";
}

function realName(name: unknown): string {
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  return clean.length >= 2 && !clean.includes(MASK) && !PLACEHOLDER_NAMES.has(clean.toLowerCase()) ? clean : "";
}

export const isOrganisationMember = (m: Pick<IMember, "category">) => m.category === "Orange";

/** The donor's own name: a tax receipt carries the name on the PAN, the form keeps the everyday one beside it. */
export function donationPersonName(d: Pick<IDonation, "donorName" | "metadata">): string {
  return realName(d.metadata?.fullName) || realName(d.donorName);
}

const phoneFilter = (digits: string) => ({ phone: { $regex: `${escapeRegex(digits)}$` } });
const emailFilter = (email: string) => ({ email: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") } });

/** Donations that count: paid, and approved when staff entered them by hand. */
export const COUNTED_DONATIONS: Record<string, any> = {
  paymentStatus: { $in: ["Success", "Partially Refunded"] },
  approvalStatus: { $nin: ["submitted", "rejected"] },
};

export interface Account {
  name: string;
  memberId?: string;
  matchedBy: "phone" | "email";
}

/** Applications that say who a contact belongs to. */
const OPEN_APPLICATIONS: Record<string, any> = {
  type: { $in: ["volunteer", "mentor", "partner", "sponsor"] },
  status: { $nin: ["Rejected", "Archived"] },
};

/**
 * The account a mobile number or email belongs to. `exceptPaymentId` leaves out the payment being saved now.
 * `withApplications` also counts someone who has only applied to volunteer, mentor, partner or sponsor.
 */
export async function findAccount(
  contact: { phone?: unknown; email?: unknown },
  exceptPaymentId?: string,
  withApplications = false
): Promise<Account | null> {
  const phone = realPhone(contact.phone);
  const email = realEmail(contact.email);
  const ways = [
    ...(phone ? [{ matchedBy: "phone" as const, filter: phoneFilter(phone) }] : []),
    ...(email ? [{ matchedBy: "email" as const, filter: emailFilter(email) }] : []),
  ];
  for (const { matchedBy, filter } of ways) {
    const member = await Member.findOne({ ...filter, category: { $ne: "Orange" } }).sort({ createdAt: 1 });
    if (member && realName(member.name)) return { name: realName(member.name), memberId: String(member._id), matchedBy };
    const donations = await Donation.find({
      ...filter,
      ...COUNTED_DONATIONS,
      donorType: { $ne: "Corporate" },
      ...(exceptPaymentId ? { razorpayPaymentId: { $ne: exceptPaymentId } } : {}),
    })
      .sort({ createdAt: 1 })
      .limit(20)
      .select("donorName metadata.fullName");
    const name = donations.map(donationPersonName).find(Boolean);
    if (name) return { name, matchedBy };
    if (!withApplications) continue;
    const applications = await Application.find({ ...filter, ...OPEN_APPLICATIONS })
      .sort({ createdAt: 1 })
      .limit(20)
      .select("type fullName organization formData.partnerType formData.sponsorType");
    const applicant = applications.filter((a) => !isOrganisationApplication(a)).map((a) => realName(a.fullName)).find(Boolean);
    if (applicant) return { name: applicant, matchedBy };
  }
  return null;
}

/** "Md. Waseem" and "md  waseem" are the same name. */
export function sameName(a: unknown, b: unknown): boolean {
  const plain = (v: unknown) => realName(v).toLowerCase().replace(/[^\p{L}\p{M}]+/gu, " ").trim();
  return Boolean(plain(a)) && plain(a) === plain(b);
}

export interface ApplicantAccount {
  account: Account | null;
  /** The mobile number is one person's and the email another's. */
  conflict: boolean;
  /** The other contact given is not on the account: only one of the two shows whose it is. */
  otherContactNew: boolean;
}

/** Who the mobile number and email on an application form already belong to. */
export async function applicantAccount(contact: { phone?: unknown; email?: unknown }): Promise<ApplicantAccount> {
  const phone = realPhone(contact.phone);
  const email = realEmail(contact.email);
  const [byPhone, byEmail] = await Promise.all([
    phone ? findAccount({ phone }, undefined, true) : null,
    email ? findAccount({ email }, undefined, true) : null,
  ]);
  const account = byPhone || byEmail;
  let conflict = false;
  if (byPhone && byEmail && !sameName(byPhone.name, byEmail.name)) {
    // One person may have spelt their name differently: a record with both contacts settles it.
    const both = { ...phoneFilter(phone), ...emailFilter(email) };
    const together = await Promise.all([
      Member.exists(both),
      Donation.exists({ ...both, ...COUNTED_DONATIONS }),
      Application.exists({ ...both, ...OPEN_APPLICATIONS }),
    ]);
    conflict = !together.some(Boolean);
  }
  return { account, conflict, otherContactNew: Boolean(account) && !(byPhone && byEmail) };
}

/** The name to save for a payment: the account's, or the typed one for a new person. */
export async function accountNameFor(
  contact: { phone?: unknown; email?: unknown },
  typed: unknown,
  exceptPaymentId?: string
): Promise<string> {
  return (await findAccount(contact, exceptPaymentId))?.name || realName(typed) || "Supporter";
}

/** "Ishaan Agrawal" → "I••••• A••••••": enough to recognise your own name, not to learn someone else's. */
export function maskName(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${Array.from(w)[0]}${MASK.repeat(Math.min(Math.max(Array.from(w).length - 1, 2), 8))}`)
    .join(" ");
}

/** True when the signed-in person proved this contact (or owns the membership) themselves. */
export function ownsAccount(req: Request, account: Account, contact: { phone?: unknown; email?: unknown }): boolean {
  const member = readMemberSession(req);
  if (member) return Boolean(account.memberId) && member.memberId === account.memberId;
  const donor = readDonorSession(req);
  if (!donor) return false;
  return account.matchedBy === "phone"
    ? Boolean(donor.phone) && phoneDigits(donor.phone) === realPhone(contact.phone)
    : Boolean(donor.email) && donor.email.toLowerCase() === realEmail(contact.email);
}

// ── Visibility on the community pages ────────────────────────────────────────

export function memberVisibility(m: Pick<IMember, "consentDisplay" | "isPublicConsent">): Visibility {
  const choice = String(m.consentDisplay || "").toLowerCase();
  if (choice === "private" || choice === "no") return "private";
  if (choice === "anonymous") return "anonymous";
  return m.isPublicConsent === false ? "private" : "public";
}

export function donationVisibility(d: Pick<IDonation, "isPublicConsent" | "metadata">): Visibility {
  const choice = d.metadata?.recognition;
  if (choice === "anonymous" || choice === "private") return choice;
  return d.isPublicConsent ? "public" : "private";
}

/** A partner or sponsor application made for a company or institution, not for the applicant themselves. */
export function isOrganisationApplication(a: Pick<IApplication, "type" | "formData" | "organization">): boolean {
  if (a.type !== "partner" && a.type !== "sponsor") return false;
  const applicant = a.formData?.partnerType || a.formData?.sponsorType;
  return applicant ? !/^individual/i.test(applicant) : Boolean(a.organization);
}

/** What the application form asked. Without an answer, or under 18, the name stays off the website. */
export function applicationVisibility(a: Pick<IApplication, "formData">): Visibility {
  if (a.formData?.ageGroup === "Under 18") return "private";
  const choice = a.formData?.recognition;
  return choice === "public" || choice === "anonymous" ? choice : "private";
}

// ── My Account ───────────────────────────────────────────────────────────────

export interface AccountRecords {
  member: IMember | null;
  donations: IDonation[];
  /** Volunteer, mentor, partner and sponsor applications that are open or approved. */
  applications: IApplication[];
}

/** The records of the signed-in person: their membership, and the donations and applications with their contact. */
export async function accountRecords(req: Request): Promise<AccountRecords | null> {
  const session = readMemberSession(req);
  const donor = session ? null : readDonorSession(req);
  if (!session && !donor) return null;
  const member = session ? await Member.findById(session.memberId) : null;
  if (session && !member) return null;

  const phone = realPhone(member?.phone || donor?.phone);
  const email = realEmail(member?.email || donor?.email);
  const or = [...(phone ? [phoneFilter(phone)] : []), ...(email ? [emailFilter(email)] : [])];
  const organisation = member ? isOrganisationMember(member) : false;
  const donations = or.length
    ? await Donation.find({ $or: or, donorType: organisation ? "Corporate" : { $ne: "Corporate" } }).sort({ createdAt: 1 })
    : [];
  const allApplications = or.length
    ? await Application.find({ $or: or, ...OPEN_APPLICATIONS }).sort({ createdAt: 1 })
    : [];
  // A person's choice must not publish or hide the company they applied for, so the two stay apart.
  // Someone whose only record is their company's application manages that one.
  // An application confirmed under the name of a mobile number's owner is theirs, not that of
  // whoever holds only the email typed on it (and the other way round).
  const theirs = (a: IApplication) => {
    const by = a.formData?.accountContact;
    return by === "phone" ? realPhone(a.phone) === phone : by === "email" ? realEmail(a.email) === email : true;
  };
  const personal = allApplications.filter((a) => !isOrganisationApplication(a) && theirs(a));
  const forCompany = organisation || (!member && !donations.length && !personal.length);
  const applications = forCompany ? allApplications.filter(isOrganisationApplication) : personal;

  // A shared email (a family, say) can sit on another member's record; that one is not this person's.
  const otherPhones = [
    ...new Set([...donations, ...applications].map((d) => realPhone(d.phone)).filter((p) => p && p !== phone)),
  ];
  if (!otherPhones.length) return { member, donations, applications };
  const others = await Member.find({
    $or: otherPhones.map(phoneFilter),
    ...(member ? { _id: { $ne: member._id } } : {}),
  }).select("phone");
  const taken = new Set(others.map((m) => realPhone(m.phone)));
  const own = (d: { phone?: string }) => !taken.has(realPhone(d.phone));
  return { member, donations: donations.filter(own), applications: applications.filter(own) };
}

/** What a person can be on the community pages; each has its own visibility. */
export const ACCOUNT_ROLES = ["member", "donor", "volunteer", "mentor", "partner", "sponsor"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

/** Only the records behind one role. */
function recordsOfRole(records: AccountRecords, role: AccountRole): AccountRecords {
  return {
    member: role === "member" ? records.member : null,
    donations: role === "donor" ? records.donations : [],
    applications: records.applications.filter((a) => a.type === role),
  };
}

export interface RoleVisibility {
  role: AccountRole;
  visibility: Visibility | "mixed";
  /** Not approved yet, so nothing is shown whatever the choice. */
  pending?: boolean;
  /** Under 18: always private. */
  locked?: boolean;
}

/** The choice for each role the person has. */
export function roleVisibilities(records: AccountRecords): RoleVisibility[] {
  return ACCOUNT_ROLES.flatMap((role) => {
    const own = recordsOfRole(records, role);
    const { member, donations, applications } = own;
    if (!member && !donations.length && !applications.length) return [];
    return {
      role,
      visibility: accountVisibility(own),
      ...(applications.length && !applications.some((a) => a.status === "Approved") ? { pending: true } : {}),
      ...(applications.length && applications.every((a) => a.formData?.ageGroup === "Under 18") ? { locked: true } : {}),
    };
  });
}

/** One choice when every record agrees, otherwise "mixed". */
export function accountVisibility(records: AccountRecords): Visibility | "mixed" {
  const all = new Set([
    ...(records.member ? [memberVisibility(records.member)] : []),
    ...records.donations.map(donationVisibility),
    ...records.applications.map(applicationVisibility),
  ]);
  return all.size === 1 ? [...all][0] : "mixed";
}

/** Saves a choice for some roles; the others keep theirs. */
export async function setRoleVisibilities(
  records: AccountRecords,
  choices: Partial<Record<AccountRole, Visibility>>
): Promise<void> {
  for (const role of ACCOUNT_ROLES) {
    const choice = choices[role];
    if (choice) await setAccountVisibility(recordsOfRole(records, role), choice);
  }
}

/** Name on the member's current card, certificate and fee receipt. */
export const memberDocumentName = (m: Pick<IMember, "name" | "issued">): string => m.issued?.name || m.name;

/** Name on the certificate of an approved registration. */
export const registrationName = (a: Pick<IApplication, "organization" | "issuedName" | "fullName">): string =>
  a.organization || a.issuedName || a.fullName;

/** Mobile and email printed on a donation's receipt. */
export const receiptContactOf = (d: Pick<IDonation, "email" | "phone" | "receiptContact">) => ({
  email: d.receiptContact?.email || d.email,
  phone: d.receiptContact?.phone || d.phone,
});

/**
 * Changes the person's name for their account, the community pages and everything issued from now on.
 * Receipts, cards and certificates already issued keep the name they were issued with.
 */
export async function renameAccount(records: AccountRecords, name: string): Promise<void> {
  const { member, donations, applications } = records;
  for (const a of applications) {
    const issuedName = a.issuedName || (a.status === "Approved" ? a.fullName : "");
    await Application.updateOne({ _id: a._id }, { $set: { fullName: name, ...(issuedName ? { issuedName } : {}) } });
  }
  if (member) {
    await Member.updateOne({ _id: member._id }, { $set: { name, "issued.name": memberDocumentName(member) } });
  }
  if (donations.length) {
    // donorName is the name on the receipt and certificate; the everyday name is kept beside it.
    await Donation.updateMany(
      { _id: { $in: donations.map((d) => d._id) } },
      { $set: { "metadata.fullName": name }, $unset: { "metadata.displayName": 1 } }
    );
  }
}

/** Saves (or, with an empty address, removes) the person's photo for My Account and the community pages. */
export async function setAccountPhoto(records: AccountRecords, photoUrl: string): Promise<void> {
  const { member, donations, applications } = records;
  const change = (field: string) => (photoUrl ? { $set: { [field]: photoUrl } } : { $unset: { [field]: 1 } });
  if (member) await Member.updateOne({ _id: member._id }, change("photoUrl"));
  if (donations.length) await Donation.updateMany({ _id: { $in: donations.map((d) => d._id) } }, change("donorPhotoUrl"));
  if (applications.length) {
    await Application.updateMany({ _id: { $in: applications.map((a) => a._id) } }, change("formData.profilePhotoUrl"));
  }
}

/**
 * The person's photo. One chosen in My Account is on all their records of that time, so the oldest record
 * with a photo has it: a photo added to a later form never replaces it, and only fills in when there is none.
 * Photos on volunteer and mentor forms are for staff only and are not used here.
 */
export function accountPhoto({ member, donations, applications }: AccountRecords): string {
  return (
    member?.photoUrl ||
    applications.find((a) => a.formData?.profilePhotoUrl)?.formData.profilePhotoUrl ||
    donations.find((d) => d.donorPhotoUrl)?.donorPhotoUrl ||
    ""
  );
}

/** The photo a person already has from their donations and applications, for the card of a new or renewed membership. */
export async function photoOnRecord(person: { phone?: unknown; email?: unknown; name: string }): Promise<string> {
  const phone = realPhone(person.phone);
  const email = realEmail(person.email);
  const or = [...(phone ? [phoneFilter(phone)] : []), ...(email ? [emailFilter(email)] : [])];
  if (!or.length) return "";
  const [donations, applications] = await Promise.all([
    Donation.find({ $or: or, ...COUNTED_DONATIONS, donorType: { $ne: "Corporate" }, donorPhotoUrl: { $gt: "" } }).sort({ createdAt: 1 }),
    Application.find({ $or: or, ...OPEN_APPLICATIONS, "formData.profilePhotoUrl": { $gt: "" } }).sort({ createdAt: 1 }),
  ]);
  // A family may share an email: with another mobile number, the name has to match too.
  const own = (recordPhone: unknown, name: unknown) => (phone && realPhone(recordPhone) === phone) || sameName(name, person.name);
  return accountPhoto({
    member: null,
    donations: donations.filter((d) => own(d.phone, donationPersonName(d))),
    applications: applications.filter((a) => !isOrganisationApplication(a) && own(a.phone, a.fullName)),
  });
}

export type ContactKind = "phone" | "email";

/** True when the mobile number or email is on a record of someone other than the signed-in person. */
export async function contactOfAnotherPerson(records: AccountRecords, kind: ContactKind, value: string): Promise<boolean> {
  const filter = kind === "phone" ? phoneFilter(value) : emailFilter(value);
  const { member, donations, applications } = records;
  if (await Member.exists({ ...filter, ...(member ? { _id: { $ne: member._id } } : {}) })) return true;
  // One contact person may act for several organisations.
  if (member && isOrganisationMember(member)) return false;
  if (
    await Donation.exists({
      ...filter,
      ...COUNTED_DONATIONS,
      donorType: { $ne: "Corporate" },
      _id: { $nin: donations.map((d) => d._id) },
    })
  ) {
    return true;
  }
  const others = await Application.find({
    ...filter,
    ...OPEN_APPLICATIONS,
    _id: { $nin: applications.map((a) => a._id) },
  }).select("type organization formData.partnerType formData.sponsorType");
  return others.some((a) => !isOrganisationApplication(a));
}

/** Saves a new mobile number or email on the person's records, so they stay linked to each other. */
export async function changeAccountContact(
  records: AccountRecords,
  kind: ContactKind,
  current: string,
  value: string,
  countryCode?: string
): Promise<void> {
  const real = kind === "phone" ? realPhone : realEmail;
  const $set: Record<string, string> = { [kind]: value };
  const code = kind === "phone" && /^\+\d{1,4}$/.test(countryCode || "") ? { countryCode: countryCode! } : {};
  // Records made with another contact of the person keep it; they are linked through the one that stays.
  const affected = (list: any[]): any[] =>
    list.filter((r) => !current || [current, ""].includes(real(r[kind]))).map((r) => r._id);
  const { member, donations, applications } = records;
  if (member) await Member.updateOne({ _id: member._id }, { $set: { ...$set, ...code } });
  const changed = new Set(affected(donations).map(String));
  for (const d of donations.filter((x) => changed.has(String(x._id)))) {
    await Donation.updateOne({ _id: d._id }, { $set: { ...$set, receiptContact: receiptContactOf(d) } });
  }
  await Application.updateMany({ _id: { $in: affected(applications) } }, { $set: { ...$set, ...code } });
}

export async function setAccountVisibility(
  records: AccountRecords,
  visibility: Visibility
): Promise<void> {
  const isPublic = visibility === "public";
  const { member, donations, applications } = records;
  if (applications.length) {
    await Application.updateMany(
      { _id: { $in: applications.map((a) => a._id) } },
      { $set: { "formData.recognition": visibility } }
    );
  }
  if (member) {
    await Member.updateOne({ _id: member._id }, { $set: { consentDisplay: visibility, isPublicConsent: isPublic } });
  }
  if (donations.length) {
    await Donation.updateMany(
      { _id: { $in: donations.map((d) => d._id) } },
      { $set: { "metadata.recognition": visibility, isPublicConsent: isPublic, websiteConsent: isPublic ? "Yes" : "No" } }
    );
  }
  if (!isPublic) return;
  // Cards the site used to copy into the directory list also remembered "not shown". For records that
  // were hidden by this person's own choice, that note must not outlive the choice.
  const numbers = [
    ...(member && memberVisibility(member) !== "public" ? [member.memberNo] : []),
    ...donations.filter((d) => donationVisibility(d) !== "public").map((d) => d.receiptNo),
  ];
  if (!numbers.length) return;
  await clearCopiedCardHide(numbers);
}

/** The site used to copy payments into the directory list; this removes "not shown" from such copies. */
export async function clearCopiedCardHide(numbers: string[]): Promise<void> {
  await SiteSetting.updateOne(
    { key: "community_directory", "data.spotlight": { $type: "array" } },
    { $set: { "data.spotlight.$[card].isPublicConsent": true } },
    { arrayFilters: [{ $or: [{ "card.memberNo": { $in: numbers } }, { "card.receiptNo": { $in: numbers } }] }] }
  );
}

// ── Forms filled from the account ────────────────────────────────────────────

export interface FormDetails {
  /** True when the account is a company's or institution's: `name` is then the organisation's. */
  organisation: boolean;
  name: string;
  contactName: string;
  contactRole: string;
  website: string;
  countryCode: string;
  phone: string;
  email: string;
  country: string;
  state: string;
  city: string;
  address: string;
  pin: string;
  ageGroup: string;
  gender: string;
}

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/** Stand-ins saved where the donor gave nothing. */
const NOT_GIVEN = /^(not specified|online supporter|0+)$/i;
const given = (v: unknown): string => {
  const text = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return NOT_GIVEN.test(text) ? "" : text;
};

/** What the website's forms fill in for the signed-in person: from their membership first, then their latest form. */
export async function formDetails(req: Request): Promise<FormDetails | null> {
  const records = await accountRecords(req);
  if (!records) return null;
  const { member } = records;
  const session = member ? null : readDonorSession(req);
  const donations = records.donations.filter((d) => ["Success", "Partially Refunded"].includes(d.paymentStatus)).reverse();
  const applications = [...records.applications].reverse();
  // Someone who has given or applied in their own name is a person, also when they once wrote for a company.
  const person =
    records.donations.map(donationPersonName).find(Boolean) ||
    records.applications.filter((a) => !isOrganisationApplication(a)).map((a) => realName(a.fullName)).find(Boolean);
  const company = applications.find(isOrganisationApplication);
  // A company's gifts are kept out of a person's account, so they are looked up only for someone with nothing of their own.
  let gift: IDonation | null = null;
  if (session && !person && !company) {
    const own = [...(realPhone(session.phone) ? [phoneFilter(realPhone(session.phone))] : []), ...(realEmail(session.email) ? [emailFilter(realEmail(session.email))] : [])];
    if (own.length) {
      gift = await Donation.findOne({ $or: own, donorType: "Corporate", paymentStatus: { $in: ["Success", "Partially Refunded"] } }).sort({ createdAt: -1 });
      if (gift) donations.push(gift);
    }
  }
  const organisation = member ? isOrganisationMember(member) : !person && Boolean(company || gift);
  const giver = gift?.metadata?.organisation;

  const name = member
    ? realName(member.name)
    : person || given(company?.organization) || given(giver?.name || gift?.donorName) || realName(company?.fullName);
  if (!name) return null;

  // The contact proved at sign-in comes first; the other one from the person's records.
  const all: { phone?: string; email?: string; countryCode?: string }[] = [...(member ? [member] : []), ...donations, ...applications];
  const ownPhone = realPhone(member?.phone || session?.phone);
  const ownEmail = realEmail(member?.email || session?.email);
  let phone = ownPhone || all.map((r) => realPhone(r.phone)).find(Boolean) || "";
  let email = ownEmail || all.map((r) => realEmail(r.email)).find(Boolean) || "";
  if (!organisation && phone && email) {
    // A contact that our records give to someone else is left for the person to type: the forms would refuse it.
    const { account, conflict } = await applicantAccount({ phone, email });
    if (conflict || (account && !sameName(account.name, name))) {
      if (ownPhone) email = "";
      else phone = "";
    }
  }
  const countryCode = all.find((r) => realPhone(r.phone) === phone && r.countryCode)?.countryCode || "+91";

  const places = [
    ...(member
      ? [{ at: Infinity, address: member.address, city: member.district, state: member.state, pin: member.pincode, country: member.metadata?.country || member.metadata?.orgCountry }]
      : []),
    ...[
      ...donations.map((d) => ({ at: +new Date(d.createdAt), address: d.address, city: d.city, state: d.state, pin: d.pincode, country: d.metadata?.country })),
      ...applications.map((a) => ({ at: +new Date(a.createdAt), address: a.formData?.address, city: a.city, state: a.state, pin: a.formData?.pin, country: a.formData?.country })),
    ].sort((a, b) => b.at - a.at),
  ]
    .map((p) => {
      const place = { country: given(p.country) || "India", state: given(p.state), city: given(p.city), address: given(p.address), pin: given(p.pin) };
      // Donations without a postal address were saved with "City, State" in its place.
      if (place.address === `${place.city}, ${place.state}`) place.address = "";
      return place;
    })
    .filter((p) => p.state && p.city);
  const place = places[0] || { country: "India", state: "", city: "", address: "", pin: "" };
  // The full address may be on an older form for the same city.
  const full = place.address ? place : places.find((p) => p.address && p.city === place.city && p.state === place.state) || place;

  const personal: { at: number; ageGroup?: string; gender?: string }[] = organisation
    ? []
    : [
        ...applications.map((a) => ({ at: +new Date(a.createdAt), ageGroup: a.formData?.ageGroup, gender: a.formData?.gender })),
        ...(member ? [{ at: +new Date(member.createdAt), ageGroup: member.metadata?.ageGroup, gender: member.metadata?.gender }] : []),
      ];
  const lastYear = Date.now() - YEAR_MS;

  return {
    organisation,
    name,
    contactName: organisation ? given(member?.metadata?.representative?.name) || given(company?.fullName) || given(giver?.contactPerson) : "",
    contactRole: organisation ? given(member?.metadata?.representative?.designation) || given(company?.formData?.contactRole) || given(giver?.designation) : "",
    website: organisation ? given(member?.metadata?.orgWebsite) || given(company?.formData?.orgWebsite) : "",
    countryCode,
    phone,
    email,
    ...place,
    address: full.address,
    pin: full.pin || place.pin,
    // An age group given long ago may no longer be right.
    ageGroup: given(personal.find((p) => p.ageGroup && p.at > lastYear)?.ageGroup),
    gender: given(personal.find((p) => p.gender)?.gender),
  };
}
