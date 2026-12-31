import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  FileText,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  User,
  Building2,
} from "lucide-react";
import {
  blockNumbersOnKeyDown,
  blockNonDigitsOnKeyDown,
  sanitizeDigits,
  sanitizeName,
} from "@/utils/formValidation";
import { INDIAN_STATES } from "@/content/locations";
import { checkExistingMembership, type MyDetails } from "@/services/memberService";
import {
  AGE_GROUPS,
  COUNTRIES,
  EMAIL_RE,
  GENDERS,
  HEAR_ABOUT_OPTIONS,
  INDIVIDUAL_TIERS,
  MAX_SPECIFIED_YEARS,
  MEMBERSHIP_TIERS,
  ORG_CONTRIBUTION_WAYS,
  ORG_HEAR_ABOUT_OPTIONS,
  ORG_TYPES,
  OTHER_CONTRIBUTION,
  PAN_RE,
  RECOGNITION_OPTIONS,
  URL_RE,
  computeValidTill,
  expiryMonthDate,
  formatDisplayDate,
  isValidPhone,
  phoneError,
  type FormMode,
  type Recognition,
  type TierType,
} from "./membershipConfig";
import {
  CheckChips,
  CheckboxRow,
  Field,
  FileUpload,
  PhoneInput,
  CityField,
  RadioCards,
  RadioPills,
  SelectInput,
  SubHeading,
  focusFirstError,
  inputClass,
  type FieldErrors,
  type UploadedFile,
} from "@/components/forms/formFields";
import { EnglishName } from "@/components/forms/EnglishName";
import { LockedName, useAccountName } from "@/components/forms/accountName";
import {
  AccountNote,
  LockedValue,
  changedValues,
  knownPlace,
  useAccountFill,
  useFixedContact,
  useMyDetails,
} from "@/components/forms/myDetails";
import { AgreementTicks } from "@/components/forms/Agreement";
import { NAMES_SOMEONE, WHATSAPP_HINT } from "@/components/forms/wizard/fieldKit";
import { MemberCardViewer, type MemberCardData } from "./MemberCard";
import { downloadReceiptPdf, type ReceiptData } from "./membershipReceipt";
import { formatDocLongDate } from "@/components/documents/docUtils";

// ============================================================================
// Form state
// ============================================================================

const INITIAL = {
  // Individual — personal & location
  fullName: "",
  ageGroup: "",
  gender: "",
  countryCode: "+91",
  phone: "",
  email: "",
  country: "India",
  state: "",
  district: "",
  fullAddress: "",
  pinCode: "",

  // Membership period (shared)
  periodChoice: "1" as "1" | "2" | "custom",
  customYears: "3",

  // Individual — additional
  hearAbout: "",
  referralName: "",

  recognition: "" as Recognition | "",

  // Organisation — details
  orgType: "",
  orgLegalName: "",
  orgWebsite: "",
  orgEmail: "",
  orgCountryCode: "+91",
  orgPhone: "",
  orgRegNumber: "",
  orgPan: "",
  orgAddress: "",
  orgCity: "",
  orgState: "",
  orgCountry: "India",
  orgPin: "",

  // Organisation — authorised representative
  repName: "",
  repDesignation: "",
  repCountryCode: "+91",
  repPhone: "",
  repEmail: "",

  // Organisation — profile & contribution
  contributions: [] as string[],
  otherContribution: "",
  orgWhyJoin: "",
  orgHearAbout: "",
  orgReferral: "",
  logoConsent: false,

  // Declarations
  declaration: false,
  optUpdates: false,
};

type FormValues = typeof INITIAL;
type FileKey = "photo" | "orgRegCert" | "orgAuthLetter";
const NO_FILES: Record<FileKey, UploadedFile | null> = {
  photo: null,
  orgRegCert: null,
  orgAuthLetter: null,
};
const POLICIES = [
  { text: "Membership Policy", to: "/membership-policy" },
  { text: "Code of Conduct", to: "/code-of-conduct" },
];

const STORAGE_DRAFT_KEY = "islah_membership_draft_v3";

const STEPS = [
  { id: 1, label: "Your Details" },
  { id: 2, label: "Membership" },
  { id: 3, label: "Review & Submit" },
];

interface SubmissionResult {
  card: MemberCardData;
  receipt: ReceiptData;
}

/** What the account fills in. The person can change all of it. */
function accountGroups(d: MyDetails | null, isOrg: boolean): (Partial<FormValues> | null)[] {
  if (!d) return [];
  const place = isOrg === d.organisation ? knownPlace(d) : null;
  const address = isOrg === d.organisation;
  if (!isOrg) {
    return [
      d.phone ? { countryCode: d.countryCode, phone: d.phone } : null,
      d.email ? { email: d.email } : null,
      AGE_GROUPS.includes(d.ageGroup) ? { ageGroup: d.ageGroup } : null,
      GENDERS.includes(d.gender) ? { gender: d.gender } : null,
      place ? { country: place.country, state: place.state, district: place.city } : null,
      place && address && d.address ? { fullAddress: d.address, pinCode: d.pin } : null,
    ];
  }
  const own = d.organisation;
  return [
    (own ? d.contactName : d.name) ? { repName: own ? d.contactName : d.name } : null,
    d.contactRole && own ? { repDesignation: d.contactRole } : null,
    d.phone ? { repCountryCode: d.countryCode, repPhone: d.phone } : null,
    d.email ? { repEmail: d.email } : null,
    own ? { orgLegalName: d.name } : null,
    own && d.website ? { orgWebsite: d.website } : null,
    own && d.phone ? { orgCountryCode: d.countryCode, orgPhone: d.phone } : null,
    own && d.email ? { orgEmail: d.email } : null,
    place ? { orgCountry: place.country, orgState: place.state, orgCity: place.city } : null,
    place && d.address ? { orgAddress: d.address, orgPin: d.pin } : null,
  ];
}

// ============================================================================
// Component
// ============================================================================

export function MembershipApplicationForm({
  mode,
  onModeChange,
  tier,
  onTierChange,
}: {
  mode: FormMode;
  onModeChange: (m: FormMode) => void;
  tier: TierType;
  onTierChange: (t: TierType) => void;
}) {
  const [typed, setValues] = useState<FormValues>(INITIAL);
  const [files, setFiles] = useState(NO_FILES);
  const [step, setStep] = useState(1);
  const [maxStepReached, setMaxStepReached] = useState(1);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [verifiedFor, setVerifiedFor] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  /** Set when the email/mobile already has a membership: such a person renews instead of applying. */
  const [existingMembership, setExistingMembership] = useState<string | null>(null);
  const [checkingExisting, setCheckingExisting] = useState(false);

  const isOrg = mode === "organisation";
  // Details from My Account. The name, mobile number and email of a signed-in person are not changed here.
  const { signedIn, details } = useMyDetails();
  const fixed = useFixedContact(details, !isOrg);
  const base = useAccountFill(INITIAL, accountGroups(details, isOrg), setValues, draftReady);
  const v = useMemo<FormValues>(() => {
    const { name, ...contact } = fixed;
    return name ? { ...typed, ...contact, fullName: name } : typed;
  }, [typed, fixed]);

  // Changed contact details need a fresh check.
  useEffect(() => {
    setExistingMembership(null);
  }, [v.email, v.phone, v.orgEmail, v.orgPhone, mode]);

  const effectiveTier: TierType = isOrg
    ? "Orange"
    : INDIVIDUAL_TIERS.includes(tier)
      ? tier
      : "Yellow";
  const tierConfig = MEMBERSHIP_TIERS[effectiveTier];
  const years = v.periodChoice === "custom" ? Number(v.customYears) || 0 : Number(v.periodChoice);
  const fee = tierConfig.amount * years;

  // A known mobile number or email (a donor, say) brings its account's name with it.
  const foundAccount = useAccountName(
    {
      phone: isValidPhone(v.countryCode, v.phone) ? v.phone : "",
      email: EMAIL_RE.test(v.email.trim()) ? v.email.trim() : "",
    },
    !isOrg && !fixed.name,
  );
  const account = fixed.name ? { name: fixed.name, owner: true } : foundAccount;

  const otpTarget = isOrg ? v.repPhone : v.phone;
  const otpCountryCode = isOrg ? v.repCountryCode : v.countryCode;
  const otpVerified = Boolean(otpTarget) && verifiedFor === `${otpCountryCode}${otpTarget}`;

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key as string]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as string];
        return next;
      });
    }
  };

  const setFile = (key: FileKey, f: UploadedFile | null) => {
    setFiles((prev) => ({ ...prev, [key]: f }));
    if (errors[key]) setErrors(({ [key]: _omit, ...rest }) => rest);
  };

  const toggleContribution = (option: string) => {
    const list = v.contributions;
    set(
      "contributions",
      list.includes(option) ? list.filter((x) => x !== option) : [...list, option],
    );
  };

  // --------------------------------------------------------------------------
  // Draft autosave (localStorage — per-device convenience only)
  // --------------------------------------------------------------------------

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft?.values) {
          // Drafts of the earlier, longer form keep only the answers that are still asked.
          const known = Object.entries(draft.values).filter(
            ([k]) => k in INITIAL && !("declAccurate" in draft.values && k === "optUpdates"),
          );
          setValues({ ...INITIAL, ...Object.fromEntries(known) });
        }
        if (draft?.mode) onModeChange(draft.mode);
        if (draft?.tier) onTierChange(draft.tier);
        setSavedLabel("Draft restored");
      }
    } catch {
      /* ignore */
    }
    setDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDirty = useMemo(() => JSON.stringify(typed) !== JSON.stringify(base), [typed, base]);

  useEffect(() => {
    if (!draftReady || !isDirty || result) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          STORAGE_DRAFT_KEY,
          JSON.stringify({ values: changedValues(typed, base), mode, tier }),
        );
        setSavedLabel(
          `Draft saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
        );
      } catch {
        /* ignore quota errors */
      }
    }, 700);
    return () => clearTimeout(t);
  }, [typed, base, mode, tier, isDirty, draftReady, result]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty && !result) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, result]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(STORAGE_DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setValues(base);
    setFiles(NO_FILES);
    setErrors({});
    setStep(1);
    setMaxStepReached(1);
    setVerifiedFor(null);
    setSavedLabel(null);
    toast.info("Application cleared.");
  };

  // Reset step-level errors when switching applicant type
  useEffect(() => {
    setErrors({});
    setStep(1);
    setMaxStepReached(1);
  }, [mode]);

  // --------------------------------------------------------------------------
  // Validation
  // --------------------------------------------------------------------------

  const validate = (s: number): FieldErrors => {
    const e: FieldErrors = {};
    const req = (key: string, val: string, msg: string) => {
      if (!val.trim()) e[key] = msg;
    };

    if (s === 1 && !isOrg) {
      if (!account && v.fullName.trim().length < 3)
        e.fullName = "Enter your full name (at least 3 letters).";
      req("ageGroup", v.ageGroup, "Select your age group.");
      if (!isValidPhone(v.countryCode, v.phone))
        e.phone = phoneError(v.countryCode, v.phone) ?? "Enter a valid mobile number.";
      if (!EMAIL_RE.test(v.email.trim()))
        e.email = "Enter a valid email address, e.g. name@example.com.";
      req("country", v.country, "Select your country.");
      req("state", v.state, "Select or enter your state / union territory.");
      req("district", v.district, "Enter your city or district.");
      if (
        v.pinCode &&
        (v.country === "India"
          ? !/^\d{6}$/.test(v.pinCode)
          : !/^[A-Za-z0-9 -]{3,10}$/.test(v.pinCode))
      )
        e.pinCode =
          v.country === "India" ? "PIN code must be 6 digits." : "Enter a valid postal code.";
    }

    if (s === 1 && isOrg) {
      req("orgType", v.orgType, "Select the type of organisation.");
      if (v.orgLegalName.trim().length < 3)
        e.orgLegalName = "Enter the organisation's registered legal name.";
      if (v.orgWebsite && !URL_RE.test(v.orgWebsite.trim()))
        e.orgWebsite = "Enter a valid website, e.g. https://example.org.";
      if (!EMAIL_RE.test(v.orgEmail.trim()))
        e.orgEmail = "Enter the organisation's official email address.";
      if (!isValidPhone(v.orgCountryCode, v.orgPhone))
        e.orgPhone = phoneError(v.orgCountryCode, v.orgPhone) ?? "Enter a valid contact number.";
      if (v.orgPan && v.orgCountry === "India" && !PAN_RE.test(v.orgPan))
        e.orgPan = "Enter a valid PAN: 5 letters, 4 digits, 1 letter (e.g. ABCCE1234F).";
      req("orgAddress", v.orgAddress, "Enter the registered office address.");
      req("orgCity", v.orgCity, "Enter the city or district.");
      req("orgState", v.orgState, "Select or enter the state / union territory.");
      req("orgCountry", v.orgCountry, "Select the country.");
      if (
        v.orgCountry === "India"
          ? !/^\d{6}$/.test(v.orgPin)
          : !/^[A-Za-z0-9 -]{3,10}$/.test(v.orgPin)
      )
        e.orgPin =
          v.orgCountry === "India" ? "Enter the 6-digit PIN code." : "Enter a valid postal code.";

      if (v.repName.trim().length < 3) e.repName = "Enter the representative's full name.";
      req("repDesignation", v.repDesignation, "Enter the representative's designation.");
      if (!isValidPhone(v.repCountryCode, v.repPhone))
        e.repPhone = phoneError(v.repCountryCode, v.repPhone) ?? "Enter a valid mobile number.";
      if (!EMAIL_RE.test(v.repEmail.trim()))
        e.repEmail = "Enter the representative's email address.";
    }

    if (s === 2) {
      if (v.periodChoice === "custom") {
        const n = Number(v.customYears);
        if (!Number.isInteger(n) || n < 3 || n > MAX_SPECIFIED_YEARS)
          e.customYears = `Enter a number of years between 3 and ${MAX_SPECIFIED_YEARS}.`;
      }
      if (isOrg) {
        if (v.contributions.length === 0)
          e.contributions = "Select at least one way your organisation could contribute.";
        if (v.contributions.includes(OTHER_CONTRIBUTION))
          req("otherContribution", v.otherContribution, "Please describe the other contribution.");
        if (v.orgWhyJoin.trim().length < 20)
          e.orgWhyJoin = "Please share a short reason (at least 20 characters).";
      }
      req("recognition", v.recognition, "Choose how you would like to be recognised.");
    }

    if (s === 3) {
      if (!v.declaration) e.declaration = "Required";
    }
    return e;
  };

  const scrollToFormTop = () => {
    const el = document.getElementById("membership-form");
    if (el)
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - 80,
        behavior: "smooth",
      });
  };

  /**
   * One membership per person: stop here when this email or mobile already has a membership, before
   * the rest of the form and the payment. The server enforces the same rule when the order is created.
   */
  const hasExistingMembership = async (): Promise<boolean> => {
    const email = (isOrg ? v.orgEmail : v.email).trim();
    const phone = isOrg ? v.orgPhone : v.phone;
    setCheckingExisting(true);
    try {
      const res = await checkExistingMembership(email, phone);
      setExistingMembership(
        res.exists ? res.message || "A membership already exists for these details." : null,
      );
      return Boolean(res.exists);
    } catch {
      // Could not check (offline / rate limit): continue; the payment step checks again.
      return false;
    } finally {
      setCheckingExisting(false);
    }
  };

  const goTo = async (target: number) => {
    // Moving forward requires every step in between to be valid
    for (let s = step; s < target; s++) {
      const e = validate(s);
      if (Object.keys(e).length) {
        setStep(s);
        setErrors(e);
        toast.error(
          `Please complete the ${Object.keys(e).length} highlighted field${Object.keys(e).length > 1 ? "s" : ""}.`,
        );
        setTimeout(() => focusFirstError(e), 50);
        return;
      }
    }
    if (step <= 1 && target > 1 && (await hasExistingMembership())) {
      setStep(1);
      scrollToFormTop();
      return;
    }
    setErrors({});
    setStep(target);
    setMaxStepReached((m) => Math.max(m, target));
    scrollToFormTop();
  };

  // --------------------------------------------------------------------------
  // Submission
  // --------------------------------------------------------------------------

  // A ref, not state: a fast double click fires twice before the disabled button re-renders,
  // which would open two checkouts and could charge the payer twice.
  const payLockRef = useRef(false);
  const handleSubmit = async () => {
    if (payLockRef.current) return;
    payLockRef.current = true;
    try {
      await runHandleSubmit();
    } finally {
      payLockRef.current = false;
    }
  };

  const runHandleSubmit = async () => {
    const e = validate(3);
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please tick the box to agree before you continue.");
      setTimeout(() => focusFirstError(e), 50);
      return;
    }
    setIsSubmitting(true);
    try {
      const from = new Date();
      const till = computeValidTill(from, years);
      // The server saves the account's name; a masked one is not sent.
      const name = isOrg
        ? v.orgLegalName.trim()
        : account
          ? account.owner
            ? account.name
            : ""
          : v.fullName.trim();
      const email = (isOrg ? v.orgEmail : v.email).trim();
      const phone = isOrg ? v.orgPhone : v.phone;
      const countryCode = isOrg ? v.orgCountryCode : v.countryCode;

      const payloadMetadata = {
        formMode: mode,
        ...(isOrg
          ? {
              orgType: v.orgType,
              orgWebsite: v.orgWebsite,
              orgOfficialPhone: `${v.orgCountryCode} ${v.orgPhone}`,
              orgRegNumber: v.orgRegNumber,
              orgPan: v.orgPan,
              orgCountry: v.orgCountry,
              representative: {
                name: v.repName,
                designation: v.repDesignation,
                phone: `${v.repCountryCode} ${v.repPhone}`,
                email: v.repEmail,
              },
              contributions: v.contributions,
              otherContribution: v.otherContribution,
              whyJoin: v.orgWhyJoin,
              hearAbout: v.orgHearAbout,
              referralName: NAMES_SOMEONE.test(v.orgHearAbout) ? v.orgReferral : "",
              logoConsent: v.logoConsent,
              declaration: {
                name: v.repName,
                designation: v.repDesignation,
                date: from.toISOString(),
              },
            }
          : {
              ageGroup: v.ageGroup,
              gender: v.gender,
              country: v.country,
              hearAbout: v.hearAbout,
              referralName: NAMES_SOMEONE.test(v.hearAbout) ? v.referralName : "",
            }),
        optUpdates: v.optUpdates,
        documents: Object.fromEntries(
          Object.entries(files)
            .filter(([, f]) => f)
            .map(([k, f]) => [k, { name: f!.name, size: f!.size, type: f!.type }]),
        ),
      };

      const { createPaymentOrder, verifyPayment } = await import("@/services/donationService");
      const { openRazorpayModal } = await import("@/utils/razorpay");

      const memberData = {
        name,
        fullName: name,
        category: effectiveTier,
        amount: fee,
        annualFee: tierConfig.amount,
        membershipPeriod: years,
        email,
        phone,
        mobile: isOrg ? v.repPhone : v.phone,
        countryCode,
        state: isOrg ? v.orgState : v.state,
        district: isOrg ? v.orgCity : v.district,
        address: isOrg ? v.orgAddress : v.fullAddress,
        pincode: isOrg ? v.orgPin : v.pinCode,
        consentDisplay: v.recognition,
        isPublicConsent: v.recognition === "public",
        metadata: payloadMetadata,
      };

      // ── Step 1: Create Razorpay Order on Backend ──
      const orderData = await createPaymentOrder({
        amount: fee,
        receipt: `mem_${Date.now()}`,
        memberData,
        notes: {
          category: effectiveTier,
          years: String(years),
          ...(name ? { name } : {}),
          email,
          phone,
          isMembership: "true",
        },
      });

      if (!orderData || !orderData.order_id) {
        throw new Error(
          orderData?.message ||
            "Could not initialize payment gateway. Please check connection and try again.",
        );
      }

      // ── Step 2: Open Razorpay Official Payment Gateway Modal ──
      const paymentResult = await openRazorpayModal({
        orderId: orderData.order_id,
        amount: orderData.amount,
        keyId: orderData.key_id,
        name: "ISLAH Welfare Foundation",
        description: `Official Membership: ${tierConfig.cardName} (${tierConfig.roleTitle}) - ${years} Year${years > 1 ? "s" : ""}`,
        prefill: {
          name,
          email,
          contact: `${countryCode}${phone}`,
        },
        notes: {
          purpose: "membership",
          isMembership: "true",
          category: effectiveTier,
          years: String(years),
          fee: String(fee),
        },
      });

      // ── Step 2.5: Upload Photo & Documents to Cloudflare R2 ──
      const { uploadSingleFile } = await import("@/services/uploadService");
      let uploadedPhotoUrl: string | undefined = undefined;

      if (!isOrg && files.photo?.file instanceof File) {
        try {
          const uploadRes = await uploadSingleFile(files.photo.file, "members/photos", false);
          uploadedPhotoUrl = uploadRes.url;
        } catch (uploadErr) {
          console.warn("Member photo Cloudflare R2 upload warning:", uploadErr);
        }
      }

      const uploadedDocs: Record<string, any> = {};
      for (const [key, f] of Object.entries(files)) {
        if (f && f.file instanceof File && key !== "photo") {
          try {
            const isConfidential = key === "orgRegCert" || key === "orgAuthLetter";
            const folder = isOrg ? "members/organizations" : "members/documents";
            const docUpload = await uploadSingleFile(f.file, folder, isConfidential);
            uploadedDocs[key] = {
              name: f.name,
              size: f.size,
              type: f.type,
              url: docUpload.url,
              publicId: docUpload.publicId,
            };
          } catch (docErr) {
            console.warn(`Document ${key} upload warning:`, docErr);
            uploadedDocs[key] = { name: f.name, size: f.size, type: f.type };
          }
        } else if (f && key !== "photo") {
          uploadedDocs[key] = { name: f.name, size: f.size, type: f.type };
        }
      }

      const finalMetadata = {
        ...payloadMetadata,
        documents: uploadedDocs,
      };

      // ── Step 3: Verify Payment Signature & Create Member in DB ──
      // From here on the money has been taken, so every failure message carries the payment ID.
      const paidId = paymentResult.razorpay_payment_id;
      const verifyData = await verifyPayment({
        razorpay_order_id: paymentResult.razorpay_order_id,
        razorpay_payment_id: paymentResult.razorpay_payment_id,
        razorpay_signature: paymentResult.razorpay_signature,
        memberData: { ...memberData, photoUrl: uploadedPhotoUrl, metadata: finalMetadata },
      }).catch((verifyErr: any) => {
        const base = verifyErr?.message || "We could not confirm your membership.";
        throw new Error(
          base.includes(paidId)
            ? base
            : `${base} Your payment was received — please contact ISLAH with payment ID ${paidId}; do not pay again.`,
        );
      });

      if (!verifyData?.success) {
        throw new Error(
          verifyData?.message ||
            `Payment received but membership could not be confirmed. Please contact ISLAH with payment ID ${paidId}.`,
        );
      }

      // ── Step 4: Clear Local Storage Draft ──
      try {
        localStorage.removeItem(STORAGE_DRAFT_KEY);
      } catch {
        /* ignore */
      }

      // ── Step 5: Render Result with Verified Official Member ID & Receipt ──
      const savedMember = verifyData.entity;
      // Only IDs issued by the server are shown; a made-up number would not match ISLAH's records.
      if (!savedMember?.memberNo) {
        throw new Error(
          `Payment received but your membership ID was not returned. Please contact ISLAH with payment ID ${paidId}; do not pay again.`,
        );
      }
      const verifiedMemberNo: string = savedMember.memberNo;
      const verifiedReceiptNo: string = verifyData.receiptNo || savedMember.receiptNo || paidId;
      const validFromDate = savedMember?.validFrom ? new Date(savedMember.validFrom) : from;
      const validTillDate = expiryMonthDate(savedMember?.validTill) ?? till;

      setResult({
        card: {
          tier: effectiveTier,
          name: savedMember.name || name,
          memberId: verifiedMemberNo,
          validFrom: formatDisplayDate(validFromDate),
          validTill: formatDisplayDate(validTillDate),
          // The photo already in the person's account comes before the one added here.
          photoUrl: isOrg
            ? undefined
            : savedMember.photoUrl === uploadedPhotoUrl
              ? uploadedPhotoUrl || files.photo?.dataUrl
              : savedMember.photoUrl,
          isOrganisation: isOrg,
        },
        receipt: {
          receiptNo: verifiedReceiptNo,
          memberId: verifiedMemberNo,
          name: savedMember.name || name,
          tier: effectiveTier,
          category: `${tierConfig.cardName} (${tierConfig.roleTitle})`,
          period: years,
          amount: fee,
          date: formatDocLongDate(new Date()),
          validFrom: formatDisplayDate(validFromDate),
          validTill: formatDisplayDate(validTillDate),
          type: "New Membership",
          paymentMode: "Online",
          paymentStatus: "Successful",
          transactionId: paymentResult.razorpay_payment_id,
        },
      });

      toast.success("Payment verified! Official membership card & receipt generated.");
      scrollToFormTop();
    } catch (err: any) {
      console.error("Membership checkout error:", err);
      const isDismissed =
        err?.message?.includes("cancelled") ||
        err?.message?.includes("dismissed") ||
        err?.description?.includes("cancelled") ||
        err?.reason === "payment_cancelled";

      if (isDismissed) {
        toast.info("Payment was cancelled. You can review your details and pay when ready.");
      } else {
        toast.error(err?.message || "Payment failed. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const startOver = () => {
    setResult(null);
    setValues(base);
    setFiles(NO_FILES);
    setStep(1);
    setMaxStepReached(1);
    setVerifiedFor(null);
    setSavedLabel(null);
  };

  // ==========================================================================
  // Render: success
  // ==========================================================================

  if (result) {
    const r = result.receipt;
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 shadow-xs">
        <div className="text-center max-w-lg mx-auto mb-6">
          <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-2">
            <CheckCheck className="w-6 h-6" />
          </div>
          <h3 className="text-xl sm:text-2xl font-semibold text-[#071527]">
            Welcome to the ISLAH Community!
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5">
            Your application has been recorded. A copy of your receipt and member card will also be
            sent to your email.
          </p>
        </div>

        <div className="grid lg:grid-cols-[1.25fr_1fr] gap-6 items-start">
          <MemberCardViewer data={result.card} />

          <div className="space-y-4">
            <dl className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs sm:text-sm">
              {[
                ["Application Reference", r.memberId],
                ["Receipt Number", r.receiptNo],
                ["Membership Category", r.category],
                ["Membership Period", `${r.period} year${r.period > 1 ? "s" : ""}`],
                ["Amount", `₹${r.amount.toLocaleString("en-IN")}`],
                ["Membership Status", "Active / In Review"],
              ].map(([k, val]) => (
                <div key={k} className="flex justify-between gap-3 px-4 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd data-personal className="font-medium text-[#071527] text-end">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadReceiptPdf(r).catch(() => toast.error("Could not generate the receipt."))
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
              >
                <FileText className="w-3.5 h-3.5" />
                Download Receipt
              </button>
              <button
                type="button"
                onClick={startOver}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-50 text-xs font-medium transition"
              >
                Submit another application
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // Render: wizard
  // ==========================================================================

  const err = (k: string) => errors[k];
  const has = (k: string) => Boolean(errors[k]);
  const textInput = (
    key: keyof FormValues,
    props: React.InputHTMLAttributes<HTMLInputElement> & { sanitize?: (s: string) => string } = {},
  ) => {
    const { sanitize, ...rest } = props;
    return (
      <>
        <input
          type="text"
          value={v[key] as string}
          onChange={(e) =>
            set(key, (sanitize ? sanitize(e.target.value) : e.target.value) as never)
          }
          className={inputClass(has(key))}
          {...rest}
        />
        {/^(fullName|orgLegalName|repName)$/.test(key) && (
          <EnglishName value={String(v[key] || "")} organisation={key.startsWith("org")} />
        )}
      </>
    );
  };
  const textArea = (key: keyof FormValues, placeholder: string, rows = 3) => (
    <textarea
      value={v[key] as string}
      onChange={(e) => set(key, e.target.value as never)}
      placeholder={placeholder}
      rows={rows}
      maxLength={1000}
      className={`${inputClass(has(key))} resize-y`}
    />
  );

  const stateField = (
    name: "state" | "orgState",
    countryValue: string,
    onChange: (val: string) => void,
  ) =>
    countryValue === "India" ? (
      <SelectInput
        value={v[name]}
        onChange={onChange}
        options={INDIAN_STATES}
        placeholder="Select state / UT"
        hasError={has(name)}
      />
    ) : (
      textInput(name, { placeholder: "State / province / region" })
    );

  const grid = "grid sm:grid-cols-2 gap-x-4 gap-y-3.5";
  const section = "pt-5 mt-5 border-t border-slate-100 space-y-3.5";

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Progress */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-6 py-3 flex items-center gap-2 sm:gap-4">
        <ol className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
          {STEPS.map((s, i) => {
            const isCurrent = step === s.id;
            const isDone = step > s.id;
            const reachable = s.id <= maxStepReached;
            return (
              <li key={s.id} className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  disabled={!reachable || isCurrent}
                  onClick={() =>
                    s.id < step ? (setErrors({}), setStep(s.id), scrollToFormTop()) : goTo(s.id)
                  }
                  className={`flex items-center gap-2 min-w-0 text-xs rounded-md px-1 py-0.5 transition ${
                    isCurrent
                      ? "text-[#071527] font-semibold"
                      : isDone
                        ? "text-emerald-700 hover:bg-emerald-50"
                        : reachable
                          ? "text-slate-600 hover:bg-slate-100"
                          : "text-slate-400"
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[13px] font-semibold shrink-0 ${
                      isCurrent
                        ? "bg-[#071527] text-white"
                        : isDone
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : s.id}
                  </span>
                  <span className={`${isCurrent ? "inline" : "hidden sm:inline"} truncate`}>
                    {s.label}
                  </span>
                </button>
                {i < STEPS.length - 1 && <span className="h-px w-4 sm:w-8 bg-slate-300 shrink-0" />}
              </li>
            );
          })}
        </ol>
        <div className="flex items-center gap-1.5 shrink-0">
          {savedLabel && (
            <span className="hidden md:inline-flex items-center gap-1 text-[13px] text-emerald-700">
              <Save className="w-3 h-3" />
              {savedLabel}
            </span>
          )}
          {isDirty && (
            <button
              type="button"
              onClick={clearDraft}
              title="Clear form"
              className="p-1.5 rounded text-slate-400 hover:text-red-500 hover:bg-white transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="p-5 sm:p-7">
        {/* ================================================================ */}
        {/* STEP 1 — YOUR DETAILS                                            */}
        {/* ================================================================ */}
        {step === 1 && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base sm:text-lg font-semibold text-[#071527]">
                  {isOrg ? "Organisation & Representative" : "Your Details"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fields marked <span className="text-red-500">*</span> are required.
                </p>
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold self-start">
                {(
                  [
                    ["individual", "Individual", User],
                    ["organisation", "Organisation", Building2],
                  ] as const
                ).map(([m, label, Icon]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onModeChange(m)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition ${
                      mode === m
                        ? "bg-white text-[#071527] shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <AccountNote signedIn={signedIn} filled={Boolean(details)} className="mb-5" />

            {!isOrg ? (
              <>
                <div className="space-y-3.5">
                  <SubHeading title="Personal information" />
                  <div className={grid}>
                    <Field
                      name="phone"
                      label="Mobile Number"
                      required
                      hint={fixed.phone ? undefined : WHATSAPP_HINT}
                      error={err("phone")}
                    >
                      {fixed.phone ? (
                        <LockedValue value={`${v.countryCode} ${v.phone}`} label="Mobile Number" />
                      ) : (
                        <PhoneInput
                          countryCode={v.countryCode}
                          onCountryCodeChange={(c) => set("countryCode", c)}
                          value={v.phone}
                          onChange={(p) => set("phone", p)}
                          hasError={has("phone")}
                        />
                      )}
                    </Field>
                    <Field name="email" label="Email Address" required error={err("email")}>
                      {fixed.email ? (
                        <LockedValue value={v.email} label="Email Address" />
                      ) : (
                        textInput("email", {
                          type: "email",
                          placeholder: "name@example.com",
                          autoComplete: "email",
                        })
                      )}
                    </Field>
                    <Field
                      name="fullName"
                      label="Full Name"
                      required
                      error={err("fullName")}
                      className="sm:col-span-2"
                    >
                      {fixed.name ? (
                        <LockedValue value={fixed.name} label="Full Name" />
                      ) : account ? (
                        <LockedName account={account} />
                      ) : (
                        textInput("fullName", {
                          placeholder: "As it should appear on your membership card",
                          sanitize: sanitizeName,
                          onKeyDown: blockNumbersOnKeyDown,
                          autoComplete: "name",
                          maxLength: 60,
                        })
                      )}
                    </Field>
                    <Field name="ageGroup" label="Age Group" required error={err("ageGroup")}>
                      <SelectInput
                        value={v.ageGroup}
                        onChange={(val) => set("ageGroup", val)}
                        options={AGE_GROUPS}
                        placeholder="Select age group"
                        hasError={has("ageGroup")}
                      />
                    </Field>
                    <Field name="gender" label="Gender" optional>
                      <SelectInput
                        value={v.gender}
                        onChange={(val) => set("gender", val)}
                        options={GENDERS}
                        placeholder="Select"
                      />
                    </Field>
                  </div>
                </div>

                <div className={section}>
                  <SubHeading title="Location" />
                  <div className="grid sm:grid-cols-3 gap-x-4 gap-y-3.5">
                    <Field name="country" label="Country" required error={err("country")}>
                      <SelectInput
                        value={v.country}
                        onChange={(val) => {
                          set("country", val);
                          set("state", "");
                          set("district", "");
                        }}
                        options={COUNTRIES}
                        hasError={has("country")}
                      />
                    </Field>
                    <Field
                      name="state"
                      label="State / Union Territory"
                      required
                      error={err("state")}
                    >
                      {stateField("state", v.country, (val) => {
                        set("state", val);
                        set("district", "");
                      })}
                    </Field>
                    <Field name="district" label="City / District" required error={err("district")}>
                      <CityField
                        state={v.state}
                        isIndia={v.country === "India"}
                        value={v.district}
                        onChange={(val) => set("district", val)}
                        hasError={has("district")}
                      />
                    </Field>
                    <Field
                      name="fullAddress"
                      label="Full Address"
                      optional
                      className="sm:col-span-2"
                    >
                      {textInput("fullAddress", {
                        placeholder: "House / street, locality, landmark",
                        autoComplete: "street-address",
                      })}
                    </Field>
                    <Field name="pinCode" label="PIN / Postal Code" optional error={err("pinCode")}>
                      {textInput("pinCode", {
                        placeholder: v.country === "India" ? "6-digit PIN" : "Postal code",
                        inputMode: v.country === "India" ? "numeric" : "text",
                        maxLength: v.country === "India" ? 6 : 10,
                        sanitize: v.country === "India" ? (s) => sanitizeDigits(s, 6) : undefined,
                        autoComplete: "postal-code",
                      })}
                    </Field>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3.5">
                  <SubHeading title="Organisation details" />
                  <div className={grid}>
                    <Field
                      name="orgLegalName"
                      label="Registered Name of Organisation"
                      required
                      error={err("orgLegalName")}
                    >
                      {textInput("orgLegalName", {
                        placeholder: "Full legal name",
                        maxLength: 120,
                      })}
                    </Field>
                    <Field
                      name="orgType"
                      label="Type of Organisation"
                      required
                      error={err("orgType")}
                    >
                      <SelectInput
                        value={v.orgType}
                        onChange={(val) => set("orgType", val)}
                        options={ORG_TYPES}
                        placeholder="Select type"
                        hasError={has("orgType")}
                      />
                    </Field>
                    <Field name="orgWebsite" label="Website" optional error={err("orgWebsite")}>
                      {textInput("orgWebsite", { type: "url", placeholder: "https://" })}
                    </Field>
                    <Field
                      name="orgEmail"
                      label="Official Email Address"
                      required
                      error={err("orgEmail")}
                    >
                      {textInput("orgEmail", {
                        type: "email",
                        placeholder: "contact@organisation.org",
                      })}
                    </Field>
                    <Field
                      name="orgPhone"
                      label="Official Contact Number"
                      required
                      error={err("orgPhone")}
                    >
                      <PhoneInput
                        countryCode={v.orgCountryCode}
                        onCountryCodeChange={(c) => set("orgCountryCode", c)}
                        value={v.orgPhone}
                        onChange={(p) => set("orgPhone", p)}
                        hasError={has("orgPhone")}
                      />
                    </Field>
                  </div>
                </div>

                <div className={section}>
                  <SubHeading title="Registration" desc="Fill in what your organisation has." />
                  <div className={grid}>
                    <Field name="orgRegNumber" label="Registration Number" optional>
                      {textInput("orgRegNumber", {
                        placeholder: "Registration no.",
                        maxLength: 60,
                      })}
                    </Field>
                    <Field name="orgPan" label="PAN / Tax ID" optional error={err("orgPan")}>
                      {textInput("orgPan", {
                        placeholder: "ABCCE1234F",
                        maxLength: 20,
                        sanitize: (s) => s.toUpperCase().replace(/\s/g, ""),
                      })}
                    </Field>
                  </div>
                </div>

                <div className={section}>
                  <SubHeading title="Registered office" />
                  <div className="grid sm:grid-cols-4 gap-x-4 gap-y-3.5">
                    <Field
                      name="orgAddress"
                      label="Registered Office Address"
                      required
                      error={err("orgAddress")}
                      className="sm:col-span-4"
                    >
                      {textInput("orgAddress", {
                        placeholder: "Building, street, locality",
                        maxLength: 250,
                      })}
                    </Field>
                    <Field name="orgCountry" label="Country" required error={err("orgCountry")}>
                      <SelectInput
                        value={v.orgCountry}
                        onChange={(val) => {
                          set("orgCountry", val);
                          set("orgState", "");
                          set("orgCity", "");
                        }}
                        options={COUNTRIES}
                      />
                    </Field>
                    <Field name="orgState" label="State / UT" required error={err("orgState")}>
                      {stateField("orgState", v.orgCountry, (val) => {
                        set("orgState", val);
                        set("orgCity", "");
                      })}
                    </Field>
                    <Field name="orgCity" label="City / District" required error={err("orgCity")}>
                      <CityField
                        state={v.orgState}
                        isIndia={v.orgCountry === "India"}
                        value={v.orgCity}
                        onChange={(val) => set("orgCity", val)}
                        hasError={has("orgCity")}
                      />
                    </Field>
                    <Field name="orgPin" label="PIN / Postal Code" required error={err("orgPin")}>
                      {textInput("orgPin", {
                        placeholder: v.orgCountry === "India" ? "6-digit PIN" : "Postal code",
                        inputMode: v.orgCountry === "India" ? "numeric" : "text",
                        maxLength: v.orgCountry === "India" ? 6 : 10,
                        sanitize:
                          v.orgCountry === "India" ? (s) => sanitizeDigits(s, 6) : undefined,
                      })}
                    </Field>
                  </div>
                </div>

                <div className={section}>
                  <SubHeading
                    title="Contact person"
                    desc="The person who fills in this form for the organisation."
                  />
                  <div className="grid sm:grid-cols-3 gap-x-4 gap-y-3.5">
                    <Field name="repName" label="Full Name" required error={err("repName")}>
                      {textInput("repName", {
                        placeholder: "Full name",
                        sanitize: sanitizeName,
                        onKeyDown: blockNumbersOnKeyDown,
                        maxLength: 60,
                      })}
                    </Field>
                    <Field
                      name="repDesignation"
                      label="Designation / Position"
                      required
                      error={err("repDesignation")}
                    >
                      {textInput("repDesignation", {
                        placeholder: "e.g. Secretary, Director",
                        maxLength: 60,
                      })}
                    </Field>
                    <Field
                      name="repPhone"
                      label="Mobile Number"
                      required
                      hint={WHATSAPP_HINT}
                      error={err("repPhone")}
                    >
                      <PhoneInput
                        countryCode={v.repCountryCode}
                        onCountryCodeChange={(c) => set("repCountryCode", c)}
                        value={v.repPhone}
                        onChange={(p) => set("repPhone", p)}
                        hasError={has("repPhone")}
                      />
                    </Field>
                    <Field name="repEmail" label="Email Address" required error={err("repEmail")}>
                      {textInput("repEmail", {
                        type: "email",
                        placeholder: "name@organisation.org",
                      })}
                    </Field>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* STEP 2 — MEMBERSHIP & INTERESTS                                  */}
        {/* ================================================================ */}
        {step === 2 && (
          <div>
            <div className="mb-5">
              <h3 className="text-base sm:text-lg font-semibold text-[#071527]">Membership</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose your membership and for how many years.
              </p>
            </div>

            {/* Category */}
            <div className="space-y-3.5">
              <SubHeading title="Membership category" />
              {!isOrg ? (
                <div role="radiogroup" className="grid sm:grid-cols-3 gap-2.5">
                  {INDIVIDUAL_TIERS.map((t) => {
                    const cfg = MEMBERSHIP_TIERS[t];
                    const active = effectiveTier === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onTierChange(t)}
                        className={`p-3.5 rounded-xl border text-start transition ${
                          active
                            ? "border-brand-orange bg-orange-50/50 ring-1 ring-brand-orange/25"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[13px] font-semibold px-2 py-0.5 rounded-full border ${cfg.badge}`}
                          >
                            {cfg.cardName}
                          </span>
                          {active && <Check className="w-4 h-4 text-brand-orange" />}
                        </div>
                        <p className="text-sm font-semibold text-[#071527] mt-2">{cfg.roleTitle}</p>
                        <p className="text-sm text-slate-800 mt-0.5">
                          ₹{cfg.amount.toLocaleString("en-IN")}{" "}
                          <span className="text-[13px] text-slate-500">/ year</span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-orange-200 bg-orange-50/40 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span
                      className={`text-[13px] font-semibold px-2 py-0.5 rounded-full border ${tierConfig.badge}`}
                    >
                      Orange Card
                    </span>
                    <p className="text-sm font-semibold text-[#071527] mt-1.5">
                      Organizational Member — Corporate Member
                    </p>
                  </div>
                  <p className="text-sm text-slate-800">
                    ₹{tierConfig.amount.toLocaleString("en-IN")}{" "}
                    <span className="text-[13px] text-slate-500">/ year</span>
                  </p>
                </div>
              )}

              <div className="grid sm:grid-cols-[1fr_auto] gap-4 items-end">
                <Field
                  name="customYears"
                  label="Membership Period"
                  required
                  error={err("customYears")}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <RadioPills
                      options={["1 Year", "2 Years", "Specify years"]}
                      value={
                        v.periodChoice === "1"
                          ? "1 Year"
                          : v.periodChoice === "2"
                            ? "2 Years"
                            : "Specify years"
                      }
                      onChange={(val) =>
                        set(
                          "periodChoice",
                          val === "1 Year" ? "1" : val === "2 Years" ? "2" : "custom",
                        )
                      }
                    />
                    {v.periodChoice === "custom" && (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Number of years"
                        value={v.customYears}
                        onKeyDown={blockNonDigitsOnKeyDown}
                        onChange={(e) => set("customYears", sanitizeDigits(e.target.value, 2))}
                        className={`${inputClass(has("customYears"))} !w-20 text-center`}
                      />
                    )}
                  </div>
                </Field>
                <div className="sm:text-end">
                  <span className="text-[13px] text-slate-500 block">Membership Fee</span>
                  <span className="text-xl font-semibold text-[#071527]">
                    ₹{(fee || 0).toLocaleString("en-IN")}
                  </span>
                  <span className="text-[13px] text-slate-500 block">
                    {`for ${years || "–"} year${years === 1 ? "" : "s"} · start date confirmed on approval`}
                  </span>
                </div>
              </div>
            </div>

            {/* Contribution */}
            {isOrg && (
              <div className={section}>
                <Field
                  name="contributions"
                  label="How would your organisation like to contribute?"
                  required
                  error={err("contributions")}
                  hint="This is not a promise to give money."
                >
                  <CheckChips
                    options={ORG_CONTRIBUTION_WAYS}
                    selected={v.contributions}
                    onToggle={toggleContribution}
                    hasError={has("contributions")}
                    columns={3}
                  />
                </Field>
                {v.contributions.includes(OTHER_CONTRIBUTION) && (
                  <Field
                    name="otherContribution"
                    label="Other contribution — please specify"
                    required
                    error={err("otherContribution")}
                  >
                    {textInput("otherContribution", {
                      placeholder: "Describe the contribution",
                      maxLength: 160,
                    })}
                  </Field>
                )}
              </div>
            )}

            {/* Additional information */}
            <div className={section}>
              <SubHeading title="Additional information" />
              {!isOrg ? (
                <div className={grid}>
                  <Field name="hearAbout" label="How did you hear about ISLAH?" optional>
                    <SelectInput
                      value={v.hearAbout}
                      onChange={(val) => set("hearAbout", val)}
                      options={HEAR_ABOUT_OPTIONS}
                      placeholder="Select an option"
                    />
                  </Field>
                  {NAMES_SOMEONE.test(v.hearAbout) && (
                    <Field name="referralName" label="Who told you?" optional>
                      {textInput("referralName", { placeholder: "Their name", maxLength: 80 })}
                    </Field>
                  )}
                </div>
              ) : (
                <div className={grid}>
                  <Field
                    name="orgWhyJoin"
                    label="Why would your organisation like to join ISLAH?"
                    required
                    error={err("orgWhyJoin")}
                    className="sm:col-span-2"
                  >
                    {textArea("orgWhyJoin", "A few lines are enough", 3)}
                  </Field>
                  <Field name="orgHearAbout" label="How did you hear about ISLAH?" optional>
                    <SelectInput
                      value={v.orgHearAbout}
                      onChange={(val) => set("orgHearAbout", val)}
                      options={ORG_HEAR_ABOUT_OPTIONS}
                      placeholder="Select an option"
                    />
                  </Field>
                  {NAMES_SOMEONE.test(v.orgHearAbout) && (
                    <Field name="orgReferral" label="Who told you?" optional>
                      {textInput("orgReferral", { placeholder: "Their name", maxLength: 80 })}
                    </Field>
                  )}
                </div>
              )}
            </div>

            {/* Documents */}
            <div className={section}>
              <SubHeading
                title={isOrg ? "Supporting documents" : "Your photo"}
                desc="Only ISLAH staff can open the papers you upload."
              />
              {!isOrg ? (
                <div className={grid}>
                  <Field
                    name="photo"
                    label="Profile Photograph"
                    optional
                    hint="Shown on your digital member card. If your account already has a photo, that one is used."
                  >
                    <FileUpload
                      value={files.photo}
                      onChange={(f) => setFile("photo", f)}
                      accept="image/jpeg,image/png,image/webp"
                      imageOnly
                    />
                  </Field>
                </div>
              ) : (
                <div className={grid}>
                  <Field name="orgRegCert" label="Registration Certificate" optional>
                    <FileUpload
                      value={files.orgRegCert}
                      onChange={(f) => setFile("orgRegCert", f)}
                      accept="image/*,application/pdf"
                    />
                  </Field>
                  <Field name="orgAuthLetter" label="Authorisation Letter" optional>
                    <FileUpload
                      value={files.orgAuthLetter}
                      onChange={(f) => setFile("orgAuthLetter", f)}
                      accept="image/*,application/pdf"
                    />
                  </Field>
                </div>
              )}
            </div>

            {/* Recognition */}
            <div className={section}>
              <SubHeading
                title="Recognition in the ISLAH Community Directory"
                desc="Your choice does not affect your application. Your contact details are never shown."
              />
              <Field
                name="recognition"
                label={
                  isOrg
                    ? "How would your organisation like to be recognised?"
                    : "How would you like your membership to be recognised?"
                }
                required
                error={err("recognition")}
              >
                <RadioCards
                  options={RECOGNITION_OPTIONS[mode]}
                  value={v.recognition}
                  onChange={(val) => set("recognition", val)}
                  hasError={has("recognition")}
                />
              </Field>
              {isOrg && v.recognition === "public" && (
                <CheckboxRow checked={v.logoConsent} onChange={(c) => set("logoConsent", c)}>
                  ISLAH may show our logo on its website. (Optional)
                </CheckboxRow>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* STEP 3 — REVIEW & SUBMIT                                         */}
        {/* ================================================================ */}
        {step === 3 && (
          <div>
            <div className="mb-5">
              <h3 className="text-base sm:text-lg font-semibold text-[#071527]">Review & Submit</h3>
              <p className="text-xs text-slate-500 mt-0.5">Check your details, then pay.</p>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <SummaryCard
                title={isOrg ? "Organisation & representative" : "Your details"}
                onEdit={() => {
                  setErrors({});
                  setStep(1);
                  scrollToFormTop();
                }}
              >
                {(isOrg
                  ? [
                      ["Organisation", v.orgLegalName],
                      ["Type", v.orgType],
                      ["Official contact", `${v.orgCountryCode} ${v.orgPhone} · ${v.orgEmail}`],
                      [
                        "Registered office",
                        [v.orgCity, v.orgState, v.orgCountry].filter(Boolean).join(", "),
                      ],
                      ["Representative", `${v.repName} (${v.repDesignation})`],
                      ["Rep. contact", `${v.repCountryCode} ${v.repPhone} · ${v.repEmail}`],
                    ]
                  : [
                      ["Name", account?.name ?? v.fullName],
                      ["Age group", v.ageGroup],
                      ["Mobile", `${v.countryCode} ${v.phone}`],
                      ["Email", v.email],
                      ["Location", [v.district, v.state, v.country].filter(Boolean).join(", ")],
                    ]
                ).map(([k, val]) => (
                  <SummaryRow key={k} label={k} value={val} />
                ))}
              </SummaryCard>
              <SummaryCard
                title="Membership"
                onEdit={() => {
                  setErrors({});
                  setStep(2);
                  scrollToFormTop();
                }}
              >
                <SummaryRow
                  label="Category"
                  value={`${tierConfig.cardName} — ${tierConfig.roleTitle}`}
                />
                <SummaryRow label="Period" value={`${years} year${years > 1 ? "s" : ""}`} />
                <SummaryRow
                  label="Membership fee"
                  value={`₹${fee.toLocaleString("en-IN")}`}
                  strong
                />
                <SummaryRow
                  label="Recognition"
                  value={
                    RECOGNITION_OPTIONS[mode].find((o) => o.id === v.recognition)?.title || "–"
                  }
                />
                <SummaryRow
                  label="Documents"
                  value={
                    Object.values(files).filter(Boolean).length
                      ? `${Object.values(files).filter(Boolean).length} attached`
                      : "None"
                  }
                />
              </SummaryCard>
            </div>

            <div className={section}>
              <AgreementTicks
                agreed={v.declaration}
                onAgree={(c) => set("declaration", c)}
                hasError={has("declaration")}
                policies={POLICIES}
                organisation={isOrg}
                updates={v.optUpdates}
                onUpdates={(c) => set("optUpdates", c)}
              />
              <p className="text-xs text-slate-600">
                You will pay safely through Razorpay. If your application needs a check, we will
                tell you when your membership starts.
              </p>
            </div>
          </div>
        )}

        {/* Existing member: renew from the status portal instead of applying again */}
        {existingMembership && step === 1 && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-900"
          >
            <p className="font-semibold">You are already an ISLAH member</p>
            <p className="mt-1 leading-relaxed">{existingMembership}</p>
            <a
              href="/my-account?tab=card"
              className="mt-2 inline-flex items-center gap-1 font-semibold text-[#071527] hover:underline"
            >
              Sign in to renew <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between gap-3 pt-5 mt-6 border-t border-slate-200">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setErrors({});
                setStep(step - 1);
                scrollToFormTop();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => goTo(step + 1)}
              disabled={checkingExisting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#071527] hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition"
            >
              {checkingExisting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <>
                  {step === 1 ? "Continue to Membership" : "Review Application"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-orange hover:bg-orange-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Opening Secure Gateway…
                </>
              ) : (
                <>
                  Proceed to Pay ₹{fee.toLocaleString("en-IN")}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Review helpers
// ============================================================================

function SummaryCard({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-orange hover:text-orange-700 px-1.5 py-0.5 rounded hover:bg-orange-50 transition"
        >
          <Pencil className="w-3 h-3" />
          Edit
        </button>
      </div>
      <dl className="space-y-1.5">{children}</dl>
    </div>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3 text-xs sm:text-[13px]">
      <dt className="text-slate-500 shrink-0">{label}</dt>
      <dd
        data-personal
        className={`text-end break-words min-w-0 ${strong ? "font-semibold text-[#071527]" : "text-slate-800"}`}
      >
        {value || "–"}
      </dd>
    </div>
  );
}
