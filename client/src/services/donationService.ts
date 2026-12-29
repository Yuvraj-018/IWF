import { apiRequest } from "./apiClient";
import { formLanguage } from "@/lib/i18n/languages";
import { inEnglish, isForeign } from "@/lib/i18n/toEnglish";
import { getMemberSession } from "./memberService";

export interface CreateOrderParams {
  amount: number;
  receipt?: string;
  notes?: Record<string, any>;
  /** The filled membership form: kept by the server in case the browser is closed right after paying. */
  memberData?: VerifyPaymentParams["memberData"];
  /** The filled donation form, kept for the same reason. */
  donationData?: VerifyPaymentParams["donationData"];
}

export interface CreateOrderResponse {
  success: boolean;
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
  message?: string;
}

export interface VerifyPaymentParams {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  donationData?: {
    donorName: string;
    donorType?: string;
    email: string;
    phone: string;
    countryCode?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    financialType: string;
    frequency?: string;
    /** Donor asked to be reminded to give again (no automatic charge). */
    reminder?: "None" | "Monthly" | "Yearly";
    amount: number;
    taxExemption?: boolean;
    pan?: string;
    panFileUrl?: string;
    donorPhotoUrl?: string;
    patientSlug?: string;
    websiteConsent?: string;
    recurringPledge?: boolean;
    pledgeMonths?: string;
    isPublicConsent?: boolean;
    /** Finance ledger work area (EDU, HLT, WYE, SLE, SJL, AGR, ENV, HRR). */
    workAreaId?: string;
    /** Structured answers from the Donation & Community Support Form. */
    metadata?: Record<string, unknown>;
  };
  memberData?: {
    name?: string;
    fullName?: string;
    fatherName?: string;
    category: string;
    annualFee?: number;
    amount?: number;
    membershipPeriod?: number | string;
    email: string;
    phone?: string;
    mobile?: string;
    countryCode?: string;
    state?: string;
    district?: string;
    address?: string;
    pincode?: string;
    consentDisplay?: string;
    isPublicConsent?: boolean;
    photoUrl?: string;
    metadata?: Record<string, any>;
    paymentMode?: string;
    isRenewal?: boolean;
    memberNo?: string;
    [key: string]: any;
  };
}

export interface VerifyPaymentResponse {
  success: boolean;
  message: string;
  payment_id: string;
  order_id: string;
  receiptNo?: string;
  /** Donation reference, ISLAH-DON-YEAR-XXXXX. */
  donationRef?: string;
  /** Donor's account name (individuals): a known mobile or email keeps its own name. */
  accountName?: string;
  entity?: any;
}

/**
 * Answers go in English, with the language the form was filled in for staff and the emails. Once the money has
 * moved (`wait` off) nothing is translated any more: the English made for the order is used again.
 */
async function withLanguage<T extends Pick<VerifyPaymentParams, "donationData" | "memberData">>(params: T, wait: boolean): Promise<T> {
  const noted = async <D extends { metadata?: Record<string, any> }>(form: D): Promise<D> => {
    const english = await inEnglish(form, "metadata", { wait });
    return { ...english, metadata: { ...english.metadata, preferredLanguage: formLanguage() } };
  };
  const out = { ...params };
  if (params.donationData) out.donationData = await noted(params.donationData);
  if (params.memberData) out.memberData = await noted(params.memberData);
  const { notes } = params as { notes?: Record<string, any> };
  if (notes) (out as { notes?: Record<string, any> }).notes = await inEnglish(notes, null, { wait });
  // The card and the receipt are printed in English letters.
  const { donationData: d, memberData: m } = out as any;
  if (wait && [d?.donorName, m?.name, m?.fullName].some(isForeign)) {
    throw new Error("Please also write the name in English letters, in the box below the name.");
  }
  return out;
}

export async function createPaymentOrder(
  params: CreateOrderParams
): Promise<CreateOrderResponse> {
  const body = await withLanguage(params, true);
  return apiRequest<CreateOrderResponse>("/create-order", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * Confirms a captured payment with the server. The money has already moved at this point, so a dropped
 * connection or a busy server must not lose it: network errors, 5xx and 409 ("still processing") are
 * retried. The server records each payment ID once, so a retry never counts the payment twice.
 */
export async function verifyPayment(
  params: VerifyPaymentParams
): Promise<VerifyPaymentResponse> {
  const delays = [1500, 3000, 6000];
  const body = await withLanguage(params, false);
  // A renewal by a member signed in with OTP may also update their contact details.
  const session = getMemberSession();
  const headers: Record<string, string> = session ? { "X-Member-Token": session.token } : {};
  for (let attempt = 0; ; attempt++) {
    try {
      return await apiRequest<VerifyPaymentResponse>("/verify-payment", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    } catch (err: any) {
      const status: number | undefined = err?.statusCode;
      // 409 means "still processing" — except a refused duplicate membership, which will not change.
      const finalConflict = err?.data?.code === "MEMBERSHIP_EXISTS";
      const retryable =
        status === undefined || status === 0 || status >= 500 || (status === 409 && !finalConflict) || status === 429;
      if (!retryable || attempt >= delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

export async function getDonationReceipt(receiptNo: string) {
  return apiRequest(`/donations/${encodeURIComponent(receiptNo)}`);
}
