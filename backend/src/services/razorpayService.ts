import crypto from "crypto";
import { razorpayInstance, RAZORPAY_CONFIG } from "../config/razorpay.js";

export interface CreateOrderParams {
  amountRupees: number;
  receipt?: string;
  notes?: Record<string, string | number>;
}

export interface RazorpayOrderResult {
  order_id: string;
  amount: number; // in paise
  currency: string;
}

export async function createRazorpayOrder({
  amountRupees,
  receipt,
  notes,
}: CreateOrderParams): Promise<RazorpayOrderResult> {
  const amountPaise = Math.round(Number(amountRupees) * 100);

  // Minimum amount validation: 100 paise (₹1.00)
  if (isNaN(amountPaise) || amountPaise < 100) {
    throw new Error("Amount must be at least ₹1.00 (100 paise)");
  }

  const options = {
    amount: amountPaise,
    currency: "INR",
    receipt: receipt || `rcpt_${Date.now()}`,
    notes: notes || {},
  };

  const order = await razorpayInstance.orders.create(options);

  return {
    order_id: order.id,
    amount: typeof order.amount === "number" ? order.amount : Number(order.amount),
    currency: order.currency || "INR",
  };
}

export function verifyRazorpaySignature({
  orderId,
  paymentId,
  signature,
}: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  if (!orderId || !paymentId || !signature) {
    return false;
  }

  const secret = RAZORPAY_CONFIG.key_secret;
  if (!secret) {
    throw new Error("Razorpay key_secret is not configured on the server");
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  // Constant-time buffer comparison to prevent timing attacks
  try {
    const expectedBuf = Buffer.from(expectedSignature, "utf8");
    const signatureBuf = Buffer.from(signature, "utf8");
    if (expectedBuf.length !== signatureBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, signatureBuf);
  } catch {
    return expectedSignature === signature;
  }
}

/** A stand-in like "dummy_..." in the environment counts as not set: anyone could sign with a known word. */
const realValue = (v?: string) => (v && !/^(https?:\/\/)?(dummy|replace|change|your|example)/i.test(v.trim()) ? v.trim() : "");
const webhookSecret = () => realValue(process.env.RAZORPAY_WEBHOOK_SECRET);

/** What staff see about the payment setup. Never the keys themselves. */
export function paymentSetup(requestOrigin: string) {
  const id = RAZORPAY_CONFIG.key_id;
  return {
    mode: !id || !RAZORPAY_CONFIG.key_secret ? "off" : id.startsWith("rzp_live_") ? "live" : "test",
    webhookUrl: realValue(process.env.RAZORPAY_WEBHOOK_URL) || `${requestOrigin}/api/webhook/razorpay`,
    webhookSecretSet: Boolean(webhookSecret()),
  };
}

export function verifyWebhookSignature({
  body,
  signature,
}: {
  body: string | Buffer | Record<string, any>;
  signature: string;
}): boolean {
  if (!body || !signature) return false;

  const secret = webhookSecret() || RAZORPAY_CONFIG.key_secret;
  if (!secret) return false;

  const bufferPayload = Buffer.isBuffer(body)
    ? body
    : typeof body === "string"
    ? Buffer.from(body, "utf8")
    : Buffer.from(JSON.stringify(body), "utf8");

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(bufferPayload)
    .digest("hex");

  try {
    const expectedBuf = Buffer.from(expectedSignature, "utf8");
    const signatureBuf = Buffer.from(signature, "utf8");
    if (expectedBuf.length !== signatureBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, signatureBuf);
  } catch {
    return expectedSignature === signature;
  }
}

/** Razorpay said no: no money moved. */
export class RefundRefusedError extends Error {}

/** No clear answer (timeout, Razorpay down): the refund may or may not have gone through. */
export class RefundUnconfirmedError extends Error {}

/**
 * Sends the donor's money back through Razorpay. Only returns when Razorpay accepted the refund;
 * otherwise it throws, so a refund is never recorded that did not happen.
 */
export async function refundRazorpayPayment({
  paymentId,
  amountPaise,
  refundNo,
  notes,
}: {
  paymentId: string;
  amountPaise: number;
  refundNo: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; status: string }> {
  let refund: any;
  try {
    refund = await razorpayInstance.payments.refund(paymentId, {
      amount: amountPaise,
      notes: { ...notes, refundNo },
    });
  } catch (err: any) {
    // A dropped connection reaches us without a status code.
    const status = Number(err?.statusCode);
    const reason = String(err?.error?.description || (status ? `Razorpay error ${status}` : "No answer from Razorpay")).replace(/\.+$/, "");
    if (status >= 400 && status < 500 && status !== 408) throw new RefundRefusedError(reason);
    throw new RefundUnconfirmedError(reason);
  }
  if (!refund?.id) throw new RefundUnconfirmedError("Razorpay sent no refund ID");
  if (refund.status === "failed") throw new RefundRefusedError("Razorpay could not complete the refund");
  return { id: refund.id, status: refund.status || "processed" };
}

/** Checks whether a refund we asked for earlier reached Razorpay. Throws when Razorpay cannot be asked. */
export async function findRazorpayRefund(paymentId: string, refundNo: string): Promise<{ id: string } | null> {
  const list: any = await razorpayInstance.payments.fetchMultipleRefund(paymentId, { count: 100 });
  const found = (list?.items || []).find((r: any) => r.notes?.refundNo === refundNo && r.status !== "failed");
  return found ? { id: found.id } : null;
}
