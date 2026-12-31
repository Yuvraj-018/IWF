import { PasswordInput } from "@/components/forms/PasswordInput";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  FileText,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Receipt,
  Award,
  X,
  ShieldCheck,
  Download,
  CreditCard,
  User,
  Calendar,
  ExternalLink,
} from "lucide-react";
import {
  blockNumbersOnKeyDown,
  blockNonDigitsOnKeyDown,
  sanitizeDigits,
  sanitizeName,
} from "@/utils/formValidation";
import { INDIAN_STATES } from "@/content/locations";
import {
  clearMemberSession,
  fetchCardPhoto,
  fetchMemberProfile,
  getMemberSession,
  memberPasswordLogin,
  sendMemberOtp,
  sendPhoneChangeOtp,
  verifyMemberOtp,
  verifyPhoneChangeOtp,
  type SupporterProfileData,
} from "@/services/memberService";
import Turnstile from "@/components/common/Turnstile";
import { downloadDonationReceiptPdf } from "@/components/documents/donationReceipt";
import { DonationCertificateViewer, type DonationCertificateData } from "@/components/documents/DonationCertificate";
import { formatDocLongDate } from "@/components/documents/docUtils";
import {
  EMAIL_RE,
  INDIVIDUAL_TIERS,
  MAX_SPECIFIED_YEARS,
  MEMBERSHIP_TIERS,
  computeValidTill,
  expiryMonthDate,
  formatDisplayDate,
  parseValidTill,
  startOfMonth,
  isValidPhone,
  phoneError,
  normaliseTier,
  type TierType,
} from "./membershipConfig";
import {
  CheckboxRow,
  Field,
  OtpVerifier,
  SECURITY_CHECK_FAILED,
  waitLabel,
  PhoneInput,
  CityField,
  RadioPills,
  SelectInput,
  SubHeading,
  focusFirstError,
  inputClass,
  type FieldErrors,
} from "@/components/forms/formFields";
import { MemberCardViewer, formatCardValidity } from "./MemberCard";
import { IssuedDocumentsNote, ProfilePhoto } from "./ProfilePhoto";
import { downloadReceiptPdf, type ReceiptData } from "./membershipReceipt";
import { AccountContactCard, AccountIdentityCard, MemberAccountTab, MemberInvolvementTab, MemberQuickActions, approvedRoles } from "./MemberAccountPanel";

// ============================================================================
// Types
// ============================================================================

interface MemberProfile {
  id: string;
  name: string;
  /** Name on the current card and fee receipt; a changed name appears on the next ones. */
  cardName: string;
  tier: TierType;
  isOrganisation: boolean;
  status: string;
  joined: string;
  validFrom: string;
  validTill: string;
  countryCode: string;
  phone: string;
  email: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  /** Renewal and plan changes are only possible once the paid period has ended. */
  renewalOpen: boolean;
  renewalMessage?: string;
}

type ContactFields = Pick<
  MemberProfile,
  "name" | "countryCode" | "phone" | "email" | "address" | "district" | "state" | "pincode"
>;


// ============================================================================
// Component
// ============================================================================

const VERIFICATION_TYPE_LABEL: Record<string, string> = {
  programme_certificate: "Donor Certificate",
  membership_certificate: "Membership",
  registration: "Registration",
};

export function MembershipStatusPortal() {
  // Lookup
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [member, setMember] = useState<MemberProfile | null>(null);
  /** Signed in as a donor without membership: only donations and receipts are shown. */
  const [donorView, setDonorView] = useState<ReceiptPerson | null>(null);
  const [supporterData, setSupporterData] = useState<SupporterProfileData | null>(null);
  /** Photo on the current card, when it was issued with one. */
  const [cardPhoto, setCardPhoto] = useState<string | undefined>();
  const cardPhotoOf = supporterData?.member?.cardHasPhoto ? supporterData.member.receiptNo || supporterData.member.id : "";
  useEffect(() => {
    let cancelled = false;
    setCardPhoto(undefined);
    if (cardPhotoOf) {
      fetchCardPhoto()
        .then((photo) => !cancelled && setCardPhoto(photo))
        .catch(() => undefined); // the card then shows the initials
    }
    return () => {
      cancelled = true;
    };
  }, [cardPhotoOf]);
  const [activeTab, setActiveTab] = useState<"card" | "donations" | "verifications" | "involvement" | "account">("card");
  /** Sign-in method on the first screen: membership ID + password, or a one-time code. */
  const [loginMode, setLoginMode] = useState<"password" | "otp">("otp");
  const [password, setPassword] = useState("");

  // Renewal
  const [stage, setStage] = useState<"overview" | "choose" | "form" | "done">("overview");
  const [path, setPath] = useState<"same" | "change">("same");
  const [newTier, setNewTier] = useState<TierType>("Yellow");
  const [periodChoice, setPeriodChoice] = useState<"1" | "2" | "custom">("1");
  const [customYears, setCustomYears] = useState("3");
  const [editingContact, setEditingContact] = useState(false);
  const [contact, setContact] = useState<ContactFields | null>(null);
  /** "<code><phone>" of a new mobile number confirmed by OTP during renewal. */
  const [newPhoneVerifiedFor, setNewPhoneVerifiedFor] = useState<string | null>(null);
  /** Server-signed proof for that new number; without it the renewal keeps the old number. */
  const [phoneProof, setPhoneProof] = useState<string | null>(null);

  // OTP step of the lookup: details are shown only after the code sent to the registered mobile.
  const [otpStep, setOtpStep] = useState<"enter" | "code">("enter");
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [humanToken, setHumanToken] = useState("");
  const [humanReset, setHumanReset] = useState(0);
  const [otpSentTo, setOtpSentTo] = useState<{ phone?: string; email?: string; hint?: string } | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const queryValid =
    /^ISLAH-M[A-Z]{2}-\d{4}-\d{3,6}$/i.test(query.trim()) ||
    /^[6-9]\d{9}$/.test(query.trim()) ||
    EMAIL_RE.test(query.trim());

  // --------------------------------------------------------------------------
  // Lookup
  // --------------------------------------------------------------------------

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  /** Back to the first step, ending the member session. */
  const backToLookup = (message?: string) => {
    clearMemberSession();
    setMember(null);
    setDonorView(null);
    setSupporterData(null);
    setOtpStep("enter");
    setOtpCode("");
    setOtpSentTo(null);
    setLookupError(message || null);
  };

  /** Loads the signed-in member's records (the server picks the member from the OTP session). */
  const fetchMember = async (identifier = query.trim(), silent = false) => {
    setLoading(true);
    setLookupError(null);
    try {
      const profileRes = await fetchMemberProfile(identifier || getMemberSession()?.memberNo || "me");
      const suppData = profileRes.success ? profileRes.data : null;
      const m = suppData?.member;
      if (!m) {
        const gifts = (suppData?.donations || []) as any[];
        const applied = suppData?.applications || [];
        if (gifts.length > 0 || applied.length > 0) {
          // A donor or applicant without membership: show their donations, receipts and applications.
          const latest = gifts[0] || {};
          setDonorView({
            name: suppData?.account?.name || latest.donorName || "Supporter",
            phone: suppData?.account?.phone || latest.phone || "",
            email: suppData?.account?.email || latest.email || "",
          });
          setSupporterData(suppData);
          return;
        }
        backToLookup("No membership, donation or application was found for this mobile number or email.");
        return;
      }
      const tier = normaliseTier(String(m.category));
      const toDate = (src: string) => {
        const d = new Date(src);
        return src && !isNaN(d.getTime()) ? formatDisplayDate(d) : src;
      };
      const found: MemberProfile = {
        id: m.memberNo,
        name: m.name,
        cardName: m.cardName || m.name,
        tier,
        isOrganisation: tier === "Orange",
        status: m.status || "Active",
        joined: toDate(m.joined || m.validFrom || ""),
        validFrom: toDate(m.validFrom || m.joined || ""),
        validTill: (() => {
          const d = expiryMonthDate(m.validTill);
          return d ? formatDisplayDate(d) : m.validTill || "";
        })(),
        countryCode: "+91",
        phone: m.phone || "",
        email: m.email || "",
        address: m.address || "",
        district: m.district || "",
        state: m.state || "",
        pincode: m.pincode || "",
        renewalOpen: m.renewalOpen ?? false,
        renewalMessage: m.renewalMessage,
      };
      const till = parseValidTill(found.validTill);
      if (till && till.getTime() < new Date().setHours(0, 0, 0, 0)) found.status = "Expired";
      // The server decides; an older server without the flag falls back to the expiry date.
      if (m.renewalOpen === undefined) found.renewalOpen = found.status === "Expired";
      setMember(found);
      setSupporterData(suppData);
      // A silent refresh (after renewal) must not leave the "renewed" confirmation screen.
      if (!silent) {
        setStage("overview");
        toast.success("Supporter & membership records loaded.");
      }
    } catch (err: any) {
      if (err?.statusCode === 401) {
        backToLookup("Your session has ended. Please verify with a new OTP.");
      } else if (err?.statusCode === 404) {
        backToLookup("No membership was found for this ID, mobile number or email.");
      } else {
        setLookupError(err?.message || "Could not load your membership. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Still signed in from earlier in this tab (e.g. after a refresh): show the records directly.
  // Links such as /my-account?tab=card (Renew / Check status buttons) open that tab.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "card" || tab === "donations" || tab === "verifications" || tab === "involvement" || tab === "account") {
      setActiveTab(tab);
    }
  }, []);

  useEffect(() => {
    const session = getMemberSession();
    if (session) fetchMember(session.memberNo, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendLookupOtp = async () => {
    if (!queryValid || otpBusy || resendIn > 0) return;
    if (!humanToken) {
      setLookupError("Please complete the security check first.");
      return;
    }
    setOtpBusy(true);
    setLookupError(null);
    try {
      const res = await sendMemberOtp(query.trim(), humanToken);
      setOtpSentTo({ phone: res.maskedPhone, email: res.maskedEmail, hint: res.devHint });
      setOtpStep("code");
      setOtpCode("");
      setResendIn(30);
    } catch (err: any) {
      const wait = Number(err?.data?.retryAfterSeconds);
      if (wait > 0) setResendIn(wait);
      setLookupError(err?.message || "Could not send the OTP. Please try again.");
    } finally {
      // Each token works once.
      setHumanToken("");
      setHumanReset((n) => n + 1);
      setOtpBusy(false);
    }
  };

  const verifyLookupOtp = async () => {
    if (otpCode.length !== 6 || otpBusy) return;
    setOtpBusy(true);
    setLookupError(null);
    try {
      const res = await verifyMemberOtp(query.trim(), otpCode);
      if (!res.success) {
        setLookupError(res.message || "Incorrect code. Please try again.");
        return;
      }
      await fetchMember(res.memberNo || query.trim());
    } catch (err: any) {
      setLookupError(err?.message || "Incorrect code. Please try again.");
    } finally {
      setOtpBusy(false);
    }
  };

  const passwordSignIn = async () => {
    if (!query.trim() || !password || otpBusy) return;
    setOtpBusy(true);
    setLookupError(null);
    try {
      const res = await memberPasswordLogin(query.trim(), password);
      if (!res.success) {
        setLookupError(res.message || "Membership ID or password is incorrect.");
        return;
      }
      setPassword("");
      await fetchMember(res.memberNo || query.trim());
    } catch (err: any) {
      setLookupError(err?.message || "Membership ID or password is incorrect.");
    } finally {
      setOtpBusy(false);
    }
  };

  const resetLookup = () => {
    backToLookup();
    setQuery("");
    setStage("overview");
    setReceipt(null);
    setActiveTab("card");
  };

  // --------------------------------------------------------------------------
  // Renewal derived values
  // --------------------------------------------------------------------------

  const targetTier: TierType = member ? (path === "same" ? member.tier : newTier) : "Yellow";
  const years = periodChoice === "custom" ? Number(customYears) || 0 : Number(periodChoice);
  const fee = MEMBERSHIP_TIERS[targetTier].amount * years;

  const renewalDates = useMemo(() => {
    if (!member) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentTill = parseValidTill(member.validTill);
    let from = startOfMonth(today);
    if (currentTill && currentTill >= today) {
      from = new Date(currentTill.getFullYear(), currentTill.getMonth() + 1, 1);
    }
    return { from, till: computeValidTill(from, Math.max(years, 1)) };
  }, [member, years]);

  // A changed mobile number must be confirmed by OTP before renewal.
  const phoneChanged = Boolean(
    member &&
      contact &&
      (contact.phone !== member.phone || contact.countryCode !== member.countryCode),
  );
  const newPhoneVerified =
    !phoneChanged || newPhoneVerifiedFor === `${contact?.countryCode}${contact?.phone}`;

  const startRenewal = (p: "same" | "change") => {
    if (!member || !member.renewalOpen) return;
    setPath(p);
    if (p === "change") {
      setNewTier(INDIVIDUAL_TIERS.find((t) => t !== member.tier) || "Yellow");
    }
    setPeriodChoice("1");
    setCustomYears("3");
    setContact({
      name: member.name,
      countryCode: member.countryCode,
      phone: member.phone,
      email: member.email,
      address: member.address,
      district: member.district,
      state: member.state,
      pincode: member.pincode,
    });
    setEditingContact(false);
    setAgree(false);
    setNewPhoneVerifiedFor(null);
    setErrors({});
    setStage("form");
  };

  const [renewalNotice, setRenewalNotice] = useState(false);
  /** "Renew membership" at the top: starts the renewal, or says from when it is possible. */
  const openRenewal = () => {
    if (!member) return;
    if (!member.renewalOpen) {
      setRenewalNotice(true);
      return;
    }
    setActiveTab("card");
    // An organisation has one plan, so there is nothing to choose.
    if (member.isOrganisation) startRenewal("same");
    else setStage("choose");
    setTimeout(
      () => document.getElementById("membership-renewal")?.scrollIntoView({ behavior: "smooth", block: "center" }),
      100,
    );
  };

  const setC = <K extends keyof ContactFields>(k: K, val: ContactFields[K]) => {
    setContact((prev) => (prev ? { ...prev, [k]: val } : prev));
    if (errors[k]) setErrors(({ [k]: _x, ...rest }) => rest);
  };

  const validateRenewal = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!member || !contact) return e;
    if (path === "change" && newTier === member.tier)
      e.newTier = "Choose a plan different from your current one.";
    if (periodChoice === "custom") {
      const n = Number(customYears);
      if (!Number.isInteger(n) || n < 3 || n > MAX_SPECIFIED_YEARS)
        e.customYears = `Enter a number of years between 3 and ${MAX_SPECIFIED_YEARS}.`;
    }
    if (editingContact) {
      if (!isValidPhone(contact.countryCode, contact.phone))
        e.phone = phoneError(contact.countryCode, contact.phone) ?? "Enter a valid mobile number.";
      if (!EMAIL_RE.test(contact.email.trim())) e.email = "Enter a valid email address.";
      if (!contact.state.trim()) e.state = "Select the state.";
      if (!contact.district.trim()) e.district = "Enter the city or district.";
      if (contact.pincode && !/^\d{6}$/.test(contact.pincode))
        e.pincode = "PIN code must be 6 digits.";
    }
    if (phoneChanged && !newPhoneVerified) e.newPhoneOtp = "Verify your new mobile number.";
    if (!agree) e.agree = "Required";
    return e;
  };

  // A ref, not state: a fast double click fires twice before the disabled button re-renders,
  // which would open two checkouts and could charge the payer twice.
  const payLockRef = useRef(false);
  const submitRenewal = async () => {
    if (payLockRef.current) return;
    payLockRef.current = true;
    try {
      await runSubmitRenewal();
    } finally {
      payLockRef.current = false;
    }
  };

  const runSubmitRenewal = async () => {
    if (!member || !contact || !renewalDates) return;
    const e = validateRenewal();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please review the highlighted fields.");
      setTimeout(() => focusFirstError(e), 50);
      return;
    }
    setSubmitting(true);
    try {
      const { createPaymentOrder, verifyPayment } = await import("@/services/donationService");
      const { openRazorpayModal } = await import("@/utils/razorpay");

      // STEP 1: Create Razorpay Order with backend
      const orderData = await createPaymentOrder({
        amount: fee,
        receipt: `renew_${Date.now()}`,
        notes: {
          memberNo: member.id,
          isRenewal: "true",
          tier: targetTier,
          years: String(years),
        },
      });

      if (!orderData || !orderData.order_id) {
        throw new Error(orderData?.message || "Could not create payment order. Please try again.");
      }

      // STEP 2: Open Razorpay Checkout Modal
      const paymentResult = await openRazorpayModal({
        orderId: orderData.order_id,
        amount: orderData.amount,
        keyId: orderData.key_id,
        name: "ISLAH Welfare Foundation",
        description: `Membership Renewal: ${targetTier} Plan (${years} Year${years > 1 ? "s" : ""})`,
        prefill: {
          name: contact.name,
          email: contact.email,
          contact: `${contact.countryCode || "+91"}${contact.phone}`,
        },
        notes: {
          purpose: "membership",
          memberNo: member.id,
          isRenewal: "true",
        },
      });

      // STEP 3: Verify Payment Signature on backend (money is taken from here on)
      const paidId = paymentResult.razorpay_payment_id;
      const verifyData = await verifyPayment({
        razorpay_order_id: paymentResult.razorpay_order_id,
        razorpay_payment_id: paymentResult.razorpay_payment_id,
        razorpay_signature: paymentResult.razorpay_signature,
        memberData: {
          isRenewal: true,
          memberNo: member.id,
          category: targetTier,
          membershipPeriod: years,
          name: contact.name,
          email: contact.email,
          phone: contact.phone,
          phoneProof: phoneChanged ? phoneProof : undefined,
        },
      }).catch((verifyErr: any) => {
        const base = verifyErr?.message || "We could not confirm your renewal.";
        throw new Error(
          base.includes(paidId)
            ? base
            : `${base} Your payment was received — please contact ISLAH with payment ID ${paidId}; do not pay again.`,
        );
      });

      // Never show "renewed" unless the server actually applied the payment.
      if (!verifyData?.success) {
        throw new Error(
          verifyData?.message ||
            `Payment received but the renewal could not be confirmed. Please contact ISLAH with payment ID ${paymentResult.razorpay_payment_id}.`,
        );
      }

      const validFrom = formatDisplayDate(renewalDates.from);
      const validTill = formatDisplayDate(renewalDates.till);
      const tierCfg = MEMBERSHIP_TIERS[targetTier];
      // The server issues the receipt number; the payment ID is the real reference if it is missing.
      const generatedReceiptNo = verifyData?.receiptNo || verifyData?.entity?.receiptNo || paidId;

      setMember({
        ...member,
        ...contact,
        cardName: contact.name,
        tier: targetTier,
        status: "Active",
        validFrom,
        validTill,
        // Just renewed: the next renewal opens after this new period ends.
        renewalOpen: false,
        renewalMessage: `Your membership is active till ${validTill}. You can renew or change your plan once it expires.`,
      });

      setReceipt({
        receiptNo: generatedReceiptNo,
        memberId: member.id,
        name: contact.name,
        tier: targetTier,
        category: `${tierCfg.cardName} (${tierCfg.roleTitle})`,
        period: years,
        amount: fee,
        date: formatDocLongDate(new Date()),
        validFrom,
        validTill,
        type: "Renewal",
        paymentMode: "Online",
        paymentStatus: "Successful",
        transactionId: paymentResult.razorpay_payment_id,
      });

      setStage("done");
      toast.success("Membership renewed and payment verified!");
      fetchMember(member.id, true);
      document
        .getElementById("membership-status")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err: any) {
      if (err?.message?.includes("cancelled") || err?.message?.includes("dismissed")) {
        toast.info("Payment cancelled.");
      } else {
        toast.error(err?.message || "Renewal failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================================================
  // Render
  // ==========================================================================

  if (!member && donorView) {
    const gifts = (supporterData?.donations || []) as any[];
    const applied = supporterData?.applications || [];
    const roles = approvedRoles(applied);
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-4 min-w-0">
          <ProfilePhoto name={donorView.name} photoUrl={supporterData?.account?.photoUrl} />
          <div>
            <h3 data-personal className="text-xl sm:text-2xl font-bold text-[#071527]">{donorView.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {[...roles, gifts.length > 0 && `${gifts.length} donation${gifts.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          </div>
          <button
            type="button"
            onClick={resetLookup}
            className="text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-50 px-2 py-1 rounded transition cursor-pointer"
          >
            Sign out
          </button>
        </div>
        {applied.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-[#071527] flex items-center gap-1.5">
              <Award className="w-4 h-4" /> My Involvement
            </h4>
            <MemberInvolvementTab applications={applied} />
          </div>
        )}
        {gifts.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-[#071527] flex items-center gap-1.5">
              <Receipt className="w-4 h-4" /> Donations &amp; Receipts
            </h4>
            <DonationReceipts donations={gifts} person={donorView} />
            <IssuedDocumentsNote />
          </div>
        )}
        {supporterData?.account && (
          <div className="grid lg:grid-cols-2 gap-5 items-start">
            <AccountIdentityCard account={supporterData.account} onUpdated={() => fetchMember("me", true)} />
            <AccountContactCard account={supporterData.account} onUpdated={() => fetchMember("me", true)} />
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          <a href="/donate#donation-form" className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-orange-600 text-white text-xs font-bold">
            {gifts.length > 0 ? "Donate again" : "Donate"}
          </a>
          <a href="/membership#membership-form" className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50">
            Become a member
          </a>
        </div>
      </div>
    );
  }

  // Signed in earlier on this device: show a loading state, not the login form, while the account loads.
  if (!member && !donorView && loading && getMemberSession()) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm max-w-md mx-auto px-6 py-14 flex flex-col items-center gap-3 text-slate-500">
        <RefreshCw className="w-6 h-6 animate-spin text-[#1c558c]" />
        <p className="text-sm font-medium">Loading your account…</p>
      </div>
    );
  }

  if (!member) {
    const sentTo = [otpSentTo?.phone, otpSentTo?.email].filter(Boolean).join(" and ");
    const securityCheck = (
      <Turnstile
        action="member_otp"
        size="flexible"
        className="!my-0"
        resetSignal={humanReset}
        onSuccess={(token) => {
          setHumanToken(token);
          setLookupError((e) => (e === SECURITY_CHECK_FAILED ? null : e));
        }}
        onExpire={() => setHumanToken("")}
        onError={() => {
          setHumanToken("");
          setLookupError(SECURITY_CHECK_FAILED);
        }}
      />
    );
    const primaryBtn =
      "w-full h-12 rounded-xl bg-[#071527] hover:bg-[#0e2a4a] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold transition flex items-center justify-center gap-2 cursor-pointer";
    const fieldInput =
      "w-full h-12 px-4 rounded-xl border border-slate-300 bg-white text-[15px] text-slate-900 placeholder:text-zinc-500 outline-none focus:border-[#1c558c] focus:ring-4 focus:ring-[#1c558c]/10 transition";
    return (
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm max-w-md mx-auto p-6 sm:p-8">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-bold text-[#071527]">Login</h2>
          <p className="text-sm text-slate-500 mt-1.5">For members and donors of ISLAH</p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 mb-6 rounded-xl bg-slate-100" role="tablist" aria-label="Sign-in method">
          {(
            [
              ["otp", "Mobile & OTP"],
              ["password", "Password"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={loginMode === mode}
              onClick={() => {
                setLoginMode(mode);
                setLookupError(null);
              }}
              className={`h-10 rounded-lg text-sm font-semibold transition cursor-pointer ${
                loginMode === mode ? "bg-white text-[#071527] shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loginMode === "password" ? (
          <div className="space-y-4">
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Membership ID, mobile or email</span>
              <input
                type="text"
                autoComplete="username"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value.trim());
                  setLookupError(null);
                }}
                placeholder="ISLAH-GR-2026-004"
                className={fieldInput}
              />
            </label>
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Password</span>
              <PasswordInput autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setLookupError(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && passwordSignIn()}
                className={fieldInput}
              />
            </label>
            <button
              type="button"
              onClick={passwordSignIn}
              disabled={!query.trim() || !password || otpBusy || loading}
              className={primaryBtn}
            >
              {(otpBusy || loading) && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{loading ? "Signing in…" : "Sign in"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode("otp");
                setLookupError(null);
              }}
              className="block mx-auto text-sm font-semibold text-[#1c558c] hover:underline cursor-pointer"
            >
              Forgot password? Sign in with OTP
            </button>
          </div>
        ) : otpStep === "enter" ? (
          <div className="space-y-4">
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Mobile number</span>
              <input
                type="text"
                inputMode="tel"
                autoComplete="tel"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value.trim());
                  setLookupError(null);
                  setResendIn(0);
                }}
                onKeyDown={(e) => e.key === "Enter" && sendLookupOtp()}
                placeholder="10-digit mobile number"
                className={fieldInput}
              />
              <span className="block text-xs text-slate-500 mt-1.5">You can also use your membership ID or email.</span>
            </label>
            {securityCheck}
            <button
              type="button"
              onClick={sendLookupOtp}
              disabled={!queryValid || otpBusy || loading || resendIn > 0 || !humanToken}
              className={primaryBtn}
            >
              {(otpBusy || loading) && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>
                {loading ? "Signing in…" : otpBusy ? "Sending OTP…" : resendIn > 0 ? `Try again in ${waitLabel(resendIn)}` : "Send OTP"}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Enter OTP</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(sanitizeDigits(e.target.value, 6));
                  setLookupError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") verifyLookupOtp();
                  else blockNonDigitsOnKeyDown(e);
                }}
                placeholder="••••••"
                className={`${fieldInput} text-center font-mono text-lg tracking-[0.5em]`}
              />
              <span className="block text-xs text-slate-500 mt-1.5">
                {sentTo ? `Sent to ${sentTo}. Valid for 10 minutes.` : "Sent to your registered mobile. Valid for 10 minutes."}
              </span>
            </label>
            {otpSentTo?.hint && <p className="text-xs text-amber-700">{otpSentTo.hint}</p>}
            <button
              type="button"
              onClick={verifyLookupOtp}
              disabled={otpCode.length !== 6 || otpBusy || loading}
              className={primaryBtn}
            >
              {(otpBusy || loading) && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{loading ? "Signing in…" : otpBusy ? "Verifying…" : "Verify & sign in"}</span>
            </button>
            {resendIn <= 0 && securityCheck}
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={sendLookupOtp}
                disabled={otpBusy || resendIn > 0 || !humanToken}
                className="font-semibold text-[#1c558c] hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
              >
                {resendIn > 0 ? `Resend in ${waitLabel(resendIn)}` : "Resend OTP"}
              </button>
              <button
                type="button"
                onClick={() => backToLookup()}
                className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Change number
              </button>
            </div>
          </div>
        )}

        {lookupError && (
          <p role="alert" className="mt-4 text-sm font-medium text-red-600 text-center">
            {lookupError}
          </p>
        )}
      </div>
    );
  }

  const tierCfg = MEMBERSHIP_TIERS[member.tier];
  const isActive = member.status.toLowerCase() === "active";
  const paid = supporterData?.member?.receipt;
  const feeReceipt: ReceiptData | null = paid
    ? {
        receiptNo: paid.receiptNo,
        memberId: member.id,
        name: member.cardName,
        tier: member.tier,
        category: `${tierCfg.cardName} (${tierCfg.roleTitle})`,
        period: paid.years,
        amount: paid.amount,
        date: formatDocLongDate(new Date(paid.paidOn)),
        validFrom: formatDisplayDate(new Date(paid.from)),
        validTill: member.validTill,
        type: paid.type,
        paymentMode: /razorpay|online/i.test(paid.paymentMode || "") ? "Online" : paid.paymentMode,
        paymentStatus: "Successful",
        transactionId: paid.transactionId || "-",
      }
    : null;
  const donations = supporterData?.donations || [];
  // Certificates only; receipts are downloaded from Donations & Receipts.
  const verifications = (supporterData?.verifications || []).filter((v) => VERIFICATION_TYPE_LABEL[v.documentType]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-100">
        <div className="flex items-center gap-4 min-w-0">
          <ProfilePhoto name={member.name} photoUrl={supporterData?.account?.photoUrl} />
          <div className="min-w-0">
            <h3 data-personal className="text-xl sm:text-2xl font-bold text-[#071527] truncate">{member.name}</h3>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="text-sm text-slate-500 font-mono">{member.id}</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  isActive
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-red-50 text-red-700 border-red-200"
                }`}
              >
                {member.status}
              </span>
              {approvedRoles(supporterData?.applications).map((role) => (
                <span key={role} className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-[#f0ebf8] text-violet-600 border-[#e2d5f5]">
                  {role}
                </span>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={resetLookup}
          className="text-sm font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 px-4 h-10 rounded-xl transition cursor-pointer"
        >
          Sign out
        </button>
      </div>

      <MemberQuickActions
        renewalOpen={member.renewalOpen}
        onRenew={openRenewal}
      />
      {renewalNotice && !member.renewalOpen && (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <Calendar className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
          <div className="flex-1 min-w-0 text-sm leading-relaxed">
            <p className="font-bold">You already have an active membership</p>
            <p>
              Your {tierCfg.cardName} membership is valid till <strong>{member.validTill}</strong>. It does not need a renewal now.
              After this date, click “Renew membership” here to renew it or change your plan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRenewalNotice(false)}
            aria-label="Close"
            className="p-1 rounded-lg text-amber-700 hover:bg-amber-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none border-b border-slate-100">
        <button
          type="button"
          onClick={() => setActiveTab("card")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
            activeTab === "card"
              ? "bg-[#071527] text-white shadow-xs"
              : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>Membership Card</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("donations")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
            activeTab === "donations"
              ? "bg-[#071527] text-white shadow-xs"
              : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Donations &amp; Receipts</span>
          {donations.length > 0 && (
            <span className={`ms-1 px-1.5 py-0.2 rounded-full text-[12px] font-extrabold ${activeTab === "donations" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"}`}>
              {donations.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("verifications")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
            activeTab === "verifications"
              ? "bg-[#071527] text-white shadow-xs"
              : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Verifications</span>
          {verifications.length > 0 && (
            <span className={`ms-1 px-1.5 py-0.2 rounded-full text-[12px] font-extrabold ${activeTab === "verifications" ? "bg-white/20 text-white" : "bg-blue-100 text-blue-800"}`}>
              {verifications.length}
            </span>
          )}
        </button>

        {(
          [
            ["involvement", "My Involvement", Award],
            ["account", "My Details & Password", User],
          ] as const
        ).map(([tab, label, Icon]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              activeTab === tab ? "bg-[#071527] text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === "involvement" && (
        <div className="pt-2">
          <MemberInvolvementTab applications={(supporterData?.applications || []) as any} />
        </div>
      )}

      {activeTab === "account" && supporterData?.member && (
        <div className="pt-2">
          <MemberAccountTab
            member={supporterData.member as any}
            identity={supporterData.account}
            onUpdated={() => fetchMember(member.id, true)}
          />
        </div>
      )}

      {/* Tab 2: Past Donations & 80G Receipts */}
      {activeTab === "donations" && (
        <div className="space-y-4 pt-2">
          <DonationReceipts donations={donations} person={member} />
          {donations.length > 0 && <IssuedDocumentsNote />}
        </div>
      )}

      {/* Tab 3: Official Verifications */}
      {activeTab === "verifications" && (
        <div className="space-y-4 pt-2">
          {verifications.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-50 border border-slate-200 text-slate-500 space-y-2">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">Official membership verified</p>
              <p className="text-xs text-slate-400">
                Member ID: {member.id} is verified in the central registry.
              </p>
              <a
                href={`/verify?ref=${encodeURIComponent(member.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#071527] text-white text-xs font-bold transition hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Verify on Public Portal</span>
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              {verifications.map((v: any, idx: number) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[12px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        {VERIFICATION_TYPE_LABEL[v.documentType] || "Certificate"}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-800">
                        {v.documentNo || member.id}
                      </span>
                      {(() => {
                        const expired = v.status === "Verified" && v.validTill && new Date(v.validTill) < new Date();
                        const label = expired ? "Expired" : v.status || "Verified";
                        const cls =
                          label === "Verified"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : label === "Expired"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-red-50 text-red-700 border-red-200";
                        return (
                          <span className={`text-[12px] px-2 py-0.2 rounded-full border font-bold ${cls}`}>{label}</span>
                        );
                      })()}
                    </div>
                    <p className="text-[13px] text-slate-500">
                      {v.title}
                      {v.issueDate ? ` · Issued ${new Date(v.issueDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}` : ""}
                    </p>
                  </div>
                  <a
                    href={`/verify?ref=${encodeURIComponent(v.documentNo || member.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    <span>Check Verification</span>
                  </a>
                  {(() => {
                    const gift =
                      v.documentType === "programme_certificate" &&
                      donations.find((d: any) => d.certificateNo === v.documentNo);
                    if (gift) return <CertificateButton donation={gift} label="Download certificate" />;
                    if (v.documentType === "membership_certificate")
                      return (
                        <button
                          type="button"
                          onClick={() => setActiveTab("card")}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                          <span>View card</span>
                        </button>
                      );
                    return null;
                  })()}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Member Card & Details */}
      {activeTab === "card" && (
        <>

      {/* ------------------------------------------------------------------ */}
      {/* Overview: card + details + actions                                 */}
      {/* ------------------------------------------------------------------ */}
      {(stage === "overview" || stage === "choose") && (
        <div className="grid lg:grid-cols-[1.25fr_1fr] gap-6 pt-5">
          <MemberCardViewer
            data={{
              tier: member.tier,
              name: member.cardName,
              memberId: member.id,
              validFrom: member.validFrom,
              validTill: member.validTill,
              isOrganisation: member.isOrganisation,
              photoUrl: cardPhoto,
            }}
          />
          <div className="space-y-4">
            <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs sm:text-sm">
              {[
                ["Plan", `${tierCfg.cardName} — ${tierCfg.roleTitle}`],
                ["Member since", formatCardValidity(member.joined, member.validTill, formatDisplayDate).validFrom || member.joined],
                ["Valid till", formatCardValidity(member.validFrom, member.validTill, formatDisplayDate).validTill || member.validTill],
                ["Location", [member.district, member.state].filter(Boolean).join(", ")],
              ].map(([k, val]) => (
                <div key={k} className="flex justify-between gap-3 px-4 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd data-personal className="font-medium text-[#071527] text-end">{val}</dd>
                </div>
              ))}
            </dl>

            {!member.renewalOpen ? (
              // No mid-term renewal or plan change: the running period is already paid for.
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 flex gap-2.5">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {member.renewalMessage ||
                    "Your membership is active. You can renew or change your plan once it expires."}
                </p>
              </div>
            ) : stage === "overview" ? (
              <button
                type="button"
                onClick={() => setStage("choose")}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-orange hover:bg-orange-600 text-white text-sm font-semibold transition"
              >
                <RotateCcw className="w-4 h-4" />
                Renew Membership
              </button>
            ) : (
              <div id="membership-renewal" className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">How would you like to renew?</p>
                <button
                  type="button"
                  onClick={() => startRenewal("same")}
                  className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-brand-orange hover:bg-orange-50/40 text-start transition group"
                >
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#071527]">
                      Renew my current plan
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-brand-orange transition" />
                  </span>
                  <span className="block text-xs text-slate-600 mt-0.5">
                    Continue as {tierCfg.cardName} · ₹{tierCfg.amount.toLocaleString("en-IN")}/year
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => startRenewal("change")}
                  disabled={member.isOrganisation}
                  className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-brand-orange hover:bg-orange-50/40 disabled:hover:border-slate-200 disabled:hover:bg-white disabled:opacity-60 text-start transition group"
                >
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#071527]">Change my plan</span>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-brand-orange transition" />
                  </span>
                  <span className="block text-xs text-slate-600 mt-0.5">
                    {member.isOrganisation
                      ? "Only one organisational plan is currently offered."
                      : "Switch to a different card category while renewing"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStage("overview")}
                  className="text-xs text-slate-500 hover:text-slate-800 px-1"
                >
                  Cancel
                </button>
              </div>
            )}

            {feeReceipt && (
              <button
                type="button"
                onClick={() =>
                  downloadReceiptPdf(feeReceipt).catch(() =>
                    toast.error("Could not generate the PDF. Please try again."),
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Download membership receipt</span>
              </button>
            )}
            <IssuedDocumentsNote />
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Renewal form                                                        */}
      {/* ------------------------------------------------------------------ */}
      {stage === "form" && contact && renewalDates && (
        <div className="pt-5">
          <button
            type="button"
            onClick={() => setStage("choose")}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 mb-3"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <h4 id="membership-renewal" className="text-base font-semibold text-[#071527]">
            {path === "same" ? "Renew your current plan" : "Change plan & renew"}
          </h4>

          <div className="grid lg:grid-cols-[1fr_18rem] gap-6 mt-4">
            <div className="space-y-5">
              {/* Plan */}
              <div className="space-y-3">
                <SubHeading title="Plan" />
                {path === "same" ? (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between">
                    <div>
                      <span
                        className={`text-[13px] font-semibold px-2 py-0.5 rounded-full border ${tierCfg.badge}`}
                      >
                        {tierCfg.cardName}
                      </span>
                      <p className="text-sm font-semibold text-[#071527] mt-1.5">
                        {tierCfg.roleTitle}
                      </p>
                    </div>
                    <span className="text-sm text-slate-800">
                      ₹{tierCfg.amount.toLocaleString("en-IN")} / year
                    </span>
                  </div>
                ) : (
                  <Field
                    name="newTier"
                    label="Choose your new plan"
                    required
                    error={errors.newTier}
                  >
                    <div role="radiogroup" className="grid sm:grid-cols-3 gap-2.5">
                      {INDIVIDUAL_TIERS.map((t) => {
                        const cfg = MEMBERSHIP_TIERS[t];
                        const isCurrent = t === member.tier;
                        const active = newTier === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={isCurrent}
                            onClick={() => {
                              setNewTier(t);
                              setErrors(({ newTier: _n, ...rest }) => rest);
                            }}
                            className={`p-3 rounded-xl border text-start transition disabled:opacity-55 disabled:cursor-not-allowed ${
                              active && !isCurrent
                                ? "border-brand-orange bg-orange-50/50 ring-1 ring-brand-orange/25"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex items-center justify-between">
                              <span
                                className={`text-[13px] font-semibold px-2 py-0.5 rounded-full border ${cfg.badge}`}
                              >
                                {cfg.cardName}
                              </span>
                              {isCurrent ? (
                                <span className="text-[12px] text-slate-500">Current</span>
                              ) : (
                                active && <Check className="w-4 h-4 text-brand-orange" />
                              )}
                            </span>
                            <span className="block text-sm font-semibold text-[#071527] mt-1.5">
                              {cfg.roleTitle}
                            </span>
                            <span className="block text-xs text-slate-700">
                              ₹{cfg.amount.toLocaleString("en-IN")} / year
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                )}

                <Field
                  name="customYears"
                  label="Renewal Period"
                  required
                  error={errors.customYears}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <RadioPills
                      options={["1 Year", "2 Years", "Specify years"]}
                      value={
                        periodChoice === "1"
                          ? "1 Year"
                          : periodChoice === "2"
                            ? "2 Years"
                            : "Specify years"
                      }
                      onChange={(val) =>
                        setPeriodChoice(val === "1 Year" ? "1" : val === "2 Years" ? "2" : "custom")
                      }
                    />
                    {periodChoice === "custom" && (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Number of years"
                        value={customYears}
                        onKeyDown={blockNonDigitsOnKeyDown}
                        onChange={(e) => setCustomYears(sanitizeDigits(e.target.value, 2))}
                        className={`${inputClass(Boolean(errors.customYears))} !w-20 text-center`}
                      />
                    )}
                  </div>
                </Field>
              </div>

              {/* Contact details */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <SubHeading
                    title="Your details"
                    desc={
                      editingContact
                        ? "Update anything that has changed."
                        : "We'll keep these unless you update them."
                    }
                  />
                  {!editingContact && (
                    <button
                      type="button"
                      onClick={() => setEditingContact(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-orange hover:bg-orange-50 px-2 py-1 rounded transition"
                    >
                      <Pencil className="w-3 h-3" /> Update
                    </button>
                  )}
                </div>

                {!editingContact ? (
                  <dl className="grid gap-y-1.5 text-xs sm:text-[13px] rounded-xl bg-slate-50/70 border border-slate-200 p-3.5">
                    {[
                      [member.isOrganisation ? "Organisation" : "Name", contact.name],
                      ["Mobile", `${contact.countryCode} ${contact.phone}`],
                      ["Email", contact.email],
                      [
                        "Address",
                        [contact.address, contact.district, contact.state, contact.pincode]
                          .filter(Boolean)
                          .join(", "),
                      ],
                    ].map(([k, val]) => (
                      <div key={k} className="flex gap-2">
                        <dt className="text-slate-500 w-16 shrink-0">{k}</dt>
                        <dd data-personal className="text-slate-800 min-w-0 break-words">{val || "–"}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3.5">
                    <p className="sm:col-span-2 text-xs text-slate-600">
                      {member.isOrganisation
                        ? "To change the organisation's name, please contact the office."
                        : "Your name can be changed in the My Details tab."}
                    </p>
                    <Field
                      name="phone"
                      label="Mobile / WhatsApp Number"
                      required
                      error={errors.phone}
                    >
                      <PhoneInput
                        countryCode={contact.countryCode}
                        onCountryCodeChange={(c) => setC("countryCode", c)}
                        value={contact.phone}
                        onChange={(p) => setC("phone", p)}
                        hasError={Boolean(errors.phone)}
                      />
                    </Field>
                    <Field name="email" label="Email Address" required error={errors.email}>
                      <input
                        type="email"
                        value={contact.email}
                        onChange={(e) => setC("email", e.target.value)}
                        className={inputClass(Boolean(errors.email))}
                      />
                    </Field>
                    <Field name="address" label="Address" optional className="sm:col-span-2">
                      <input
                        type="text"
                        value={contact.address}
                        onChange={(e) => setC("address", e.target.value)}
                        className={inputClass(false)}
                      />
                    </Field>
                    <div className="sm:col-span-2 grid sm:grid-cols-[1fr_1fr_7rem] gap-x-4 gap-y-3.5">
                      <Field name="state" label="State / UT" required error={errors.state}>
                        <SelectInput
                          value={contact.state}
                          onChange={(val) => {
                            setC("state", val);
                            if (val !== contact.state) setC("district", "");
                          }}
                          options={INDIAN_STATES}
                          placeholder="Select state"
                          hasError={Boolean(errors.state)}
                        />
                      </Field>
                      <Field
                        name="district"
                        label="City / District"
                        required
                        error={errors.district}
                      >
                        <CityField
                          state={contact.state}
                          value={contact.district}
                          onChange={(val) => setC("district", val)}
                          hasError={Boolean(errors.district)}
                        />
                      </Field>
                      <Field name="pincode" label="PIN" optional error={errors.pincode}>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={contact.pincode}
                          onKeyDown={blockNonDigitsOnKeyDown}
                          onChange={(e) => setC("pincode", sanitizeDigits(e.target.value, 6))}
                          className={inputClass(Boolean(errors.pincode))}
                        />
                      </Field>
                    </div>
                    {phoneChanged && (
                      <div id="field-newPhoneOtp" className="sm:col-span-2 scroll-mt-28">
                        <p className="text-xs font-semibold text-slate-700 mb-1">
                          Verify your new mobile number
                        </p>
                        <OtpVerifier
                          target={contact.phone}
                          displayTarget={`${contact.countryCode} ${contact.phone}`}
                          verified={newPhoneVerified}
                          onSend={(token) => sendPhoneChangeOtp(contact.phone, contact.countryCode, token)}
                          onVerify={(code) => verifyPhoneChangeOtp(contact.phone, code)}
                          onVerified={(res) => {
                            setPhoneProof(res.phoneProof || null);
                            setNewPhoneVerifiedFor(`${contact.countryCode}${contact.phone}`);
                            setErrors(({ newPhoneOtp: _n, ...rest }) => rest);
                          }}
                          hasError={Boolean(errors.newPhoneOtp)}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Summary */}
            <aside className="lg:sticky lg:top-24 self-start rounded-xl border border-slate-200 p-4 space-y-3">
              <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Renewal summary
              </h5>
              <dl className="space-y-1.5 text-xs sm:text-[13px]">
                {[
                  ["Plan", MEMBERSHIP_TIERS[targetTier].cardName],
                  ["Period", `${years || "–"} year${years === 1 ? "" : "s"}`],
                  [
                    "New validity",
                    `${formatDisplayDate(renewalDates.from)} – ${formatDisplayDate(renewalDates.till)}`,
                  ],
                ].map(([k, val]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt className="text-slate-500">{k}</dt>
                    <dd data-personal className="text-slate-800 text-end">{val}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-2 pt-2 border-t border-slate-100">
                  <dt className="text-slate-700 font-medium">Amount payable</dt>
                  <dd data-personal className="text-[#071527] font-semibold text-base">
                    ₹{(fee || 0).toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>
              <div id="field-agree" className="scroll-mt-28">
                <CheckboxRow
                  checked={agree}
                  onChange={(c) => {
                    setAgree(c);
                    setErrors(({ agree: _a, ...rest }) => rest);
                  }}
                  required
                  hasError={Boolean(errors.agree)}
                >
                  My details are accurate and I agree to the{" "}
                  <a
                    href="/membership-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-brand-orange font-semibold underline underline-offset-2"
                  >
                    Membership Policy
                  </a>{" "}
                  and{" "}
                  <a
                    href="/code-of-conduct"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-brand-orange font-semibold underline underline-offset-2"
                  >
                    Code of Conduct
                  </a>
                  .
                </CheckboxRow>
              </div>
              <button
                type="button"
                onClick={submitRenewal}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-orange hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold transition"
              >
                {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                {submitting ? "Processing…" : `Renew & Pay ₹${(fee || 0).toLocaleString("en-IN")}`}
              </button>
            </aside>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* Done                                                                */}
      {/* ------------------------------------------------------------------ */}
      {stage === "done" && receipt && (
        <div className="pt-5">
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm mb-5">
            <CheckCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Your membership has been renewed until <strong>{receipt.validTill}</strong>. Your
              updated card is below.
            </span>
          </div>
          <div className="grid lg:grid-cols-[1.25fr_1fr] gap-6 items-start">
            <MemberCardViewer
              data={{
                tier: member.tier,
                name: member.cardName,
                memberId: member.id,
                validFrom: member.validFrom,
                validTill: member.validTill,
                isOrganisation: member.isOrganisation,
                photoUrl: cardPhoto,
              }}
            />
            <div className="space-y-3">
              <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs sm:text-sm">
                {[
                  ["Receipt Number", receipt.receiptNo],
                  ["Plan", receipt.category],
                  ["Period", `${receipt.period} year${receipt.period > 1 ? "s" : ""}`],
                  ["Amount", `₹${receipt.amount.toLocaleString("en-IN")}`],
                ].map(([k, val]) => (
                  <div key={k} className="flex justify-between gap-3 px-4 py-2.5">
                    <dt className="text-slate-500">{k}</dt>
                    <dd data-personal className="font-medium text-[#071527] text-end">{val}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                onClick={() =>
                  downloadReceiptPdf(receipt).catch(() =>
                    toast.error("Could not generate the receipt."),
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
              >
                <FileText className="w-3.5 h-3.5" />
                Download Receipt
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}

/** Donations with one-click receipt PDFs; shared by the member and donor views of My Account. */
interface ReceiptPerson {
  name: string;
  phone: string;
  email: string;
}

/** "+91 9876543210", whichever way the number was saved. */
const receiptPhone = (d: any) =>
  d.phone ? (String(d.phone).startsWith("+") ? String(d.phone) : `${d.countryCode || "+91"} ${d.phone}`) : "-";

function DonationReceipts({ donations, person }: { donations: any[]; person: ReceiptPerson }) {
  return (
    <>
    {donations.length === 0 ? (
      <div className="p-12 text-center rounded-2xl bg-slate-50 border border-slate-200 text-slate-500 space-y-2">
        <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-bold text-slate-700">No linked donation receipts found</p>
        <p className="text-xs text-slate-400">
          Any future donations made with this phone ({person.phone}) or email ({person.email}) will automatically show here with 1-click receipts.
        </p>
      </div>
    ) : (
      <div className="space-y-3">
        {donations.map((d: any) => (
          <div
            key={d.receiptNo}
            className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-emerald-700">
                  ₹{Number(d.amount).toLocaleString("en-IN")}
                </span>
                <span className="text-[13px] font-mono text-slate-500">#{d.receiptNo}</span>
                {d.is80GEligible && (
                  <span className="px-2 py-0.2 rounded text-[12px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                    80G Tax Deductible
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-700 font-semibold">{d.financialType || "General Donation"}</div>
              <div className="text-[13px] text-slate-400 flex items-center gap-2">
                <span>{new Date(d.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                {d.certificateNo && <span>• Cert: #{d.certificateNo}</span>}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadDonationReceiptPdf({
                    receiptNo: d.receiptNo,
                    paidAt: new Date(d.createdAt),
                    donorName: d.donorName || person.name,
                    donorType: d.donorType || "Individual",
                    pan: d.taxExemption ? d.pan : undefined,
                    // Only what the donation itself holds, so a changed profile does not change the receipt.
                    address: d.receiptAddress || d.address || [d.city, d.state].filter(Boolean).join(", "),
                    email: d.email || "-",
                    phone: receiptPhone(d),
                    taxRequested: Boolean(d.taxExemption),
                    amount: Number(d.amount),
                    paymentMode: d.paymentMode || "Online",
                    paymentStatus: d.paymentStatus === "Success" ? "Successful" : d.paymentStatus,
                    transactionId: d.transactionId || "-",
                    frequency: d.frequency || "One Time",
                    purpose: d.financialType || "General Donation",
                  }).catch(() => toast.error("Failed to generate PDF"))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Download Receipt (PDF)</span>
              </button>
              <CertificateButton donation={d} />
            </div>
          </div>
        ))}
      </div>
    )}
    </>
  );
}

/** Donor certificate of appreciation for one successful donation, opened in a viewer with PDF/PNG/Share. */
function CertificateButton({ donation, label = "Certificate" }: { donation: any; label?: string }) {
  const [open, setOpen] = useState(false);
  if (donation.paymentStatus && donation.paymentStatus !== "Success") return null;
  const paidAt = new Date(donation.createdAt);
  const data: DonationCertificateData = {
    donorName: donation.donorName || "Supporter",
    amount: Number(donation.amount),
    cause: donation.financialType || "ISLAH Programmes",
    date: formatDocLongDate(paidAt),
    year: paidAt.getFullYear(),
    certificateNo: donation.certificateNo || String(donation.receiptNo).replace(/RCPT|REC/i, "CERT"),
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
      >
        <Award className="w-3.5 h-3.5 text-brand-orange" />
        <span>{label}</span>
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Donation certificate"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#071527]">Certificate of Appreciation</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <DonationCertificateViewer data={data} />
          </div>
        </div>
      )}
    </>
  );
}
