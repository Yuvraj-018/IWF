/**
 * OTP delivery through APITxT (https://apitxt.com/developer/otp-api).
 *
 * APITxT only delivers the code; generating and checking it is done by otpService.
 * Env:
 *   APITXT_AUTH_KEY     required to send (from the APITxT dashboard)
 *   APITXT_CHANNEL      sms (default) | whatsapp | voice
 *   APITXT_TEMPLATE_ID  optional DLT template id for SMS
 *   APITXT_WA_TEMPLATE  optional WhatsApp template name (channel=whatsapp)
 *   APITXT_WA_PROJECT   optional WhatsApp project ref id (channel=whatsapp)
 */
const APITXT_OTP_URL = "https://apitxt.com/api/sendOTP";

export function isSmsConfigured(): boolean {
  return Boolean(process.env.APITXT_AUTH_KEY?.trim());
}

/** Splits "+91" and "98765 43210" into APITxT's `country` and `mobile` fields. */
export function toApitxtNumber(countryCode: string | undefined, phone: string): { country: string; mobile: string } | null {
  const country = String(countryCode || "+91").replace(/\D/g, "") || "91";
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith(country) && digits.length > 10) digits = digits.slice(country.length);
  digits = digits.replace(/^0+/, "");
  if (digits.length < 6 || digits.length > 14) return null;
  return { country, mobile: `${country}${digits}` };
}

export interface SmsResult {
  ok: boolean;
  requestId?: string;
  error?: string;
}

export async function sendOtpSms(countryCode: string | undefined, phone: string, otp: string): Promise<SmsResult> {
  const authkey = process.env.APITXT_AUTH_KEY?.trim();
  if (!authkey) return { ok: false, error: "SMS delivery is not configured" };

  const number = toApitxtNumber(countryCode, phone);
  if (!number) return { ok: false, error: "Invalid mobile number" };

  const channel = (process.env.APITXT_CHANNEL || "sms").trim().toLowerCase();
  const body = new URLSearchParams({
    authkey,
    mobile: number.mobile,
    otp,
    channel,
    country: number.country,
  });
  const templateId = process.env.APITXT_TEMPLATE_ID?.trim();
  if (channel === "sms" && templateId) body.set("template_id", templateId);
  if (channel === "whatsapp") {
    if (process.env.APITXT_WA_TEMPLATE) body.set("template_name", process.env.APITXT_WA_TEMPLATE.trim());
    if (process.env.APITXT_WA_PROJECT) body.set("project_ref_id", process.env.APITXT_WA_PROJECT.trim());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(APITXT_OTP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
      signal: controller.signal,
    });
    const data: any = await response.json().catch(() => null);
    if (response.ok && data?.status === "success") {
      return { ok: true, requestId: data?.data?.request_id };
    }
    const error = (data && (data.message || data.error)) || `APITxT responded with ${response.status}`;
    console.warn("APITxT OTP send failed:", error);
    return { ok: false, error: String(error) };
  } catch (e: any) {
    const error = e?.name === "AbortError" ? "APITxT request timed out" : e?.message || "APITxT request failed";
    console.warn("APITxT OTP send error:", error);
    return { ok: false, error };
  } finally {
    clearTimeout(timer);
  }
}
