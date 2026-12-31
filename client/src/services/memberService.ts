import { inEnglish } from "@/lib/i18n/toEnglish";
import { useEffect, useState } from "react";
import { blobToDataUrl } from "@/components/documents/docUtils";
import { API_BASE_URL, apiRequest } from "./apiClient";

export interface RegisterMemberPayload {
  name?: string;
  fullName?: string;
  fatherName?: string;
  category: string;
  email: string;
  phone?: string;
  mobile?: string;
  countryCode?: string;
  state: string;
  district: string;
  address?: string;
  pincode?: string;
  membershipPeriod?: number | string;
  paymentMode?: string;
  transactionId?: string;
  paymentDate?: string;
  consentDisplay?: string;
  photoUrl?: string;
  metadata?: Record<string, any>;
}

export interface MemberRecord {
  memberNo?: string;
  id?: string;
  name: string;
  category: MemberCategory | string;
  annualFee: number;
  email?: string;
  phone: string;
  state: string;
  district: string;
  address?: string;
  status: "Active" | "Expired" | "Pending";
  validFrom?: string;
  validTill: string;
  receiptNo?: string;
  joined?: string;
}

export interface RegisterMemberResponse {
  success: boolean;
  message: string;
  member: MemberRecord;
}

export type MemberCategory = "Community" | "Contributing" | "Patron" | "Blue" | "Yellow" | "Green";

export interface MemberStatusResponse {
  success: boolean;
  member: {
    id: string;
    name: string;
    category: MemberCategory | string;
    state: string;
    district: string;
    status: "Active" | "Expired" | "Pending" | string;
    validTill: string;
    joined: string;
  };
}

export interface ListMembersResponse {
  success: boolean;
  count: number;
  data: MemberRecord[];
}

export interface OtpResponse {
  success: boolean;
  message: string;
  devHint?: string;
  maskedPhone?: string;
  maskedEmail?: string;
  channels?: Array<"sms" | "email" | "console">;
  retryAfterSeconds?: number;
}

// ── Member session ───────────────────────────────────────────────────────────
// The status portal shows personal details only after an OTP to the member's registered mobile.
// The server then issues a short-lived token, kept for this browser tab only.
const MEMBER_SESSION_KEY = "islah_member_session";

interface MemberSession {
  token: string;
  memberNo: string;
  expiresAt: number;
}

/** Signed-in member on this device (kept for 30 days, until they sign out). */
export function getMemberSession(): MemberSession | null {
  try {
    const raw = localStorage.getItem(MEMBER_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as MemberSession;
    if (!session?.token || Date.now() > session.expiresAt) {
      localStorage.removeItem(MEMBER_SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function clearMemberSession() {
  try {
    localStorage.removeItem(MEMBER_SESSION_KEY);
  } catch {
    /* storage unavailable */
  }
  notifyMemberSession();
}

/** Tells the header (and other tabs via the storage event) that the member signed in or out. */
export const MEMBER_SESSION_EVENT = "islah-member-session";
function notifyMemberSession() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MEMBER_SESSION_EVENT));
}

/** True while a member is signed in on this device; updates on sign-in and sign-out. */
export function useMemberSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false); // false on the server and first render
  useEffect(() => {
    const check = () => setSignedIn(!!getMemberSession());
    check();
    window.addEventListener(MEMBER_SESSION_EVENT, check);
    window.addEventListener("storage", check);
    return () => {
      window.removeEventListener(MEMBER_SESSION_EVENT, check);
      window.removeEventListener("storage", check);
    };
  }, []);
  return signedIn;
}

export function memberHeaders(): Record<string, string> {
  const session = getMemberSession();
  return session ? { "X-Member-Token": session.token } : {};
}

export interface RenewMemberPayload {
  memberNo: string;
  membershipPeriod: number;
  /** "same" keeps the current category; "change" switches to `category`. */
  renewalType?: "same" | "change";
  category?: string;
  /** Contact details the member chose to update during renewal. */
  contactUpdates?: Partial<{
    name: string;
    countryCode: string;
    phone: string;
    email: string;
    address: string;
    district: string;
    state: string;
    pincode: string;
  }>;
  paymentMode?: string;
  transactionId?: string;
}

export interface RenewMemberResponse {
  success: boolean;
  message: string;
  member: {
    id: string;
    name: string;
    category: MemberCategory;
    state: string;
    district: string;
    status: string;
    validTill: string;
    receiptNo: string;
  };
}

export async function registerMember(
  payload: RegisterMemberPayload
): Promise<RegisterMemberResponse> {
  return apiRequest<RegisterMemberResponse>("/members", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function checkMemberStatus(
  memberNo: string
): Promise<MemberStatusResponse> {
  return apiRequest<MemberStatusResponse>(
    `/members/status/${encodeURIComponent(memberNo)}`,
    { headers: memberHeaders() }
  );
}

export type AccountRole = "member" | "donor" | "volunteer" | "mentor" | "partner" | "sponsor";

export interface PersonAccount {
  name: string;
  visibility: Visibility | "mixed";
  /** The choice for each role the person has. `pending`: not approved yet. `locked`: under 18, always private. */
  roles?: { role: AccountRole; visibility: Visibility | "mixed"; pending?: boolean; locked?: boolean }[];
  /** False for organisations: the office changes their name. */
  canRename: boolean;
  phone?: string;
  email?: string;
  photoUrl?: string;
}

export interface SupporterProfileData {
  /** Name and visibility the signed-in person can change. */
  account?: PersonAccount | null;
  member: {
    id: string;
    memberNo: string;
    name: string;
    fatherName?: string;
    category: MemberCategory | string;
    annualFee: number;
    status: string;
    validFrom: string;
    validTill: string;
    joined: string;
    phone: string;
    email: string;
    state: string;
    district: string;
    address: string;
    pincode: string;
    receiptNo?: string;
    certificateNo?: string;
    /** Name printed on the current card and fee receipt; a new name appears on the next ones. */
    cardName?: string;
    /** The current card was issued with a photo: see fetchCardPhoto. */
    cardHasPhoto?: boolean;
    /** Latest membership payment; null when its details were not kept. */
    receipt?: {
      receiptNo: string;
      type: "New Membership" | "Renewal";
      amount: number;
      years: number;
      paidOn: string;
      from: string;
      till: string;
      paymentMode?: string;
      transactionId?: string;
    } | null;
    consentDisplay: string;
    isPublicConsent: boolean;
    photoUrl?: string;
    /** False while the paid period runs: renewal and plan changes open only after expiry. */
    renewalOpen?: boolean;
    renewalMessage?: string;
  } | null;
  donations: Array<{
    receiptNo: string;
    certificateNo: string;
    donorName: string;
    amount: number;
    financialType: string;
    paymentMode: string;
    paymentStatus: string;
    transactionId?: string;
    taxExemption: boolean;
    pan?: string;
    createdAt: string;
  }>;
  verifications: Array<{
    documentNo: string;
    documentType: string;
    title: string;
    issuedTo: string;
    issueDate: string;
    validTill: string | null;
    status: string;
  }>;
  applications: Array<{
    applicationId: string;
    type: string;
    status: string;
    createdAt: string;
  }>;
  stats: {
    totalDonated: number;
    donationsCount: number;
    hasActiveMembership: boolean;
  };
}

export interface SupporterProfileResponse {
  success: boolean;
  data: SupporterProfileData;
  message?: string;
}

export async function fetchMemberProfile(
  identifier: string
): Promise<SupporterProfileResponse> {
  return apiRequest<SupporterProfileResponse>(
    `/members/profile/${encodeURIComponent(identifier)}`,
    { headers: memberHeaders() }
  );
}

export async function listMembers(params?: {
  category?: string;
  state?: string;
  search?: string;
  status?: string;
}): Promise<ListMembersResponse> {
  const query = new URLSearchParams();
  if (params?.category && params.category !== "All") query.set("category", params.category);
  if (params?.state && params.state !== "All") query.set("state", params.state);
  if (params?.search) query.set("search", params.search);
  if (params?.status) query.set("status", params.status);

  const qs = query.toString();
  return apiRequest<ListMembersResponse>(`/members${qs ? `?${qs}` : ""}`);
}

/** Whether a membership already exists for this email or mobile (one membership per person). */
export async function checkExistingMembership(
  email: string,
  phone: string
): Promise<{ success: boolean; exists: boolean; active?: boolean; message?: string }> {
  return apiRequest("/members/check-existing", {
    method: "POST",
    body: JSON.stringify({ email, phone }),
  });
}

/** The account a mobile number or email belongs to. The name is masked unless its owner is signed in. */
export interface AccountLookup {
  name: string;
  owner: boolean;
  /** Which of the two contacts it was found by. */
  matchedBy?: "phone" | "email";
  /** The mobile number is one person's and the email another's. */
  conflict?: boolean;
}

export async function lookupAccount(
  phone: string,
  email: string,
  /** "application" also looks at volunteer, mentor, partner and sponsor applications. */
  form?: "application"
): Promise<{ success: boolean; known: boolean } & Partial<AccountLookup>> {
  return apiRequest("/members/account-lookup", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ phone, email, form }),
  });
}

/** Sends an OTP to the registered mobile (and email) of the membership matching this ID, mobile or email. */
export async function sendMemberOtp(identifier: string, turnstileToken: string): Promise<OtpResponse> {
  return apiRequest<OtpResponse>("/members/send-otp", {
    method: "POST",
    body: JSON.stringify({ identifier, turnstileToken }),
  });
}

/** Checks the OTP and, when correct, starts the member session used by the status portal. */
export async function verifyMemberOtp(
  identifier: string,
  code: string
): Promise<{ success: boolean; message: string; memberNo?: string }> {
  const res = await apiRequest<{
    success: boolean;
    message: string;
    token?: string;
    memberNo?: string;
    expiresInMinutes?: number;
  }>("/members/verify-otp", {
    method: "POST",
    body: JSON.stringify({ identifier, code }),
  });
  if (res.success && res.token) {
    const session: MemberSession = {
      token: res.token,
      memberNo: res.memberNo || "",
      // Expire a minute early so the portal never sends a token the server has just rejected.
      expiresAt: Date.now() + Math.max((res.expiresInMinutes || 30) - 1, 1) * 60_000,
    };
    try {
      localStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(session));
    } catch {
      /* storage unavailable: the session lasts until the page is closed */
    }
    notifyMemberSession();
  }
  return { success: res.success, message: res.message, memberNo: res.memberNo };
}

function startMemberSession(res: { token?: string; memberNo?: string; expiresInMinutes?: number }) {
  if (!res.token) return;
  const session: MemberSession = {
    token: res.token,
    memberNo: res.memberNo || "",
    expiresAt: Date.now() + Math.max((res.expiresInMinutes || 30) - 1, 1) * 60_000,
  };
  try {
    localStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable: the session lasts until the page is closed */
  }
  notifyMemberSession();
}

/** Signs in with membership ID (or mobile / email) and the member's own password. */
export async function memberPasswordLogin(
  identifier: string,
  password: string
): Promise<{ success: boolean; message: string; memberNo?: string }> {
  const res = await apiRequest<{ success: boolean; message: string; token?: string; memberNo?: string; expiresInMinutes?: number }>(
    "/members/login",
    { method: "POST", body: JSON.stringify({ identifier, password }) }
  );
  if (res.success) startMemberSession(res);
  return { success: res.success, message: res.message, memberNo: res.memberNo };
}

export interface MemberAccountInfo {
  memberNo: string;
  hasPassword: boolean;
  passwordSetAt: string | null;
  signedInWith: "otp" | "password";
}

export async function getMemberAccount(): Promise<{ success: boolean; data?: MemberAccountInfo; message?: string }> {
  return apiRequest("/members/me", { headers: memberHeaders() });
}

export async function setMemberPassword(password: string, currentPassword?: string) {
  return apiRequest<{ success: boolean; message: string }>("/members/me/password", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ password, currentPassword }),
  });
}

type PhotoResponse = { success: boolean; message: string; photoUrl?: string };

export async function uploadMyPhoto(photo: Blob): Promise<PhotoResponse> {
  const body = new FormData();
  body.append("file", photo, "photo.jpg");
  return apiRequest<PhotoResponse>("/members/me/photo", { method: "POST", headers: memberHeaders(), body });
}

export async function removeMyPhoto(): Promise<PhotoResponse> {
  return apiRequest<PhotoResponse>("/members/me/photo", { method: "DELETE", headers: memberHeaders() });
}

/** The photo on the member's current card, as a data URL so the card can be downloaded with it. */
export async function fetchCardPhoto(): Promise<string | undefined> {
  const res = await fetch(`${API_BASE_URL}/members/me/card-photo`, { headers: memberHeaders() });
  return res.ok ? blobToDataUrl(await res.blob()) : undefined;
}

export interface MemberEditableDetails {
  fatherName?: string;
  address?: string;
  pincode?: string;
  district?: string;
  state?: string;
  name?: string;
  visibility?: Visibility;
  /** A choice for some roles only. */
  roleVisibility?: Partial<Record<AccountRole, Visibility>>;
}

/** How a person appears on the community pages. */
export type Visibility = "public" | "anonymous" | "private";

export async function updateMyMemberDetails(details: MemberEditableDetails) {
  const changes = await inEnglish(details, null);
  return apiRequest<{ success: boolean; message: string }>("/members/me", {
    method: "PUT",
    headers: memberHeaders(),
    body: JSON.stringify(changes),
  });
}

/** Sends an OTP to a new mobile number the signed-in member wants to use. */
export async function sendPhoneChangeOtp(phone: string, countryCode: string, turnstileToken: string): Promise<OtpResponse> {
  return apiRequest<OtpResponse>("/members/send-otp", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ purpose: "verify_phone", phone, countryCode, turnstileToken }),
  });
}

/** Checks the new-mobile OTP; the returned proof lets the renewal save that number. */
export async function verifyPhoneChangeOtp(
  phone: string,
  code: string
): Promise<{ success: boolean; message: string; phoneProof?: string }> {
  return apiRequest("/members/verify-otp", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ purpose: "verify_phone", phone, code }),
  });
}

type ContactChange = { phone: string; countryCode: string } | { email: string };

/** Sends an OTP to the new mobile number or email the signed-in person wants on their account. */
export async function sendContactChangeOtp(change: ContactChange, turnstileToken: string): Promise<OtpResponse> {
  return apiRequest<OtpResponse>("/members/send-otp", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ purpose: "change_contact", ...change, turnstileToken }),
  });
}

/** Checks that OTP and saves the new mobile number or email. */
export async function confirmContactChange(change: ContactChange, code: string): Promise<{ success: boolean; message: string }> {
  const res = await apiRequest<{ success: boolean; message: string; token?: string; expiresInMinutes?: number }>("/members/verify-otp", {
    method: "POST",
    headers: memberHeaders(),
    body: JSON.stringify({ purpose: "change_contact", ...change, code }),
  });
  // A donor's sign-in is tied to the contact, so the server sends a new one.
  if (res.success) startMemberSession(res);
  return res;
}

export async function renewMember(
  payload: RenewMemberPayload
): Promise<RenewMemberResponse> {
  return apiRequest<RenewMemberResponse>("/members/renew", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** The signed-in person's own details, which the forms fill in. */
export interface MyDetails {
  /** The account is a company's or institution's; `name` is then the organisation's. */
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

export async function getMyDetails(): Promise<MyDetails | null> {
  const res = await apiRequest<{ success: boolean; data: MyDetails | null }>("/members/me/form-details", { headers: memberHeaders() });
  return res.data || null;
}
