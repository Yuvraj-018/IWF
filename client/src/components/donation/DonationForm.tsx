import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Info,
  Lock,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  CheckboxRow,
  CityField,
  Field,
  FileUpload,
  PhoneInput,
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
  COUNTRIES,
  EMAIL_RE,
  PAN_RE,
  isValidPhone,
  phoneError,
} from "@/components/forms/formRules";
import { INDIAN_STATES } from "@/content/locations";
import {
  AREA_WORK_CODES,
  DOCUMENTATION_OPTIONS,
  DONOR_CATEGORIES,
  DONOR_INDIVIDUAL,
  DONOR_ORGANISATION,
  GATEWAY_FEE_DISCLAIMER,
  GENERAL_SUPPORT,
  HEALTHCARE_AREA,
  HEAR_ABOUT_OPTIONS,
  MAX_ONLINE_DONATION,
  MIN_DONATION,
  NON_RECURRING_SUPPORT,
  ORGANISATION_TYPES,
  PATIENT_PROGRAMME,
  PRESET_AMOUNTS,
  RECOGNITION_LABEL,
  RECOGNITION_OPTIONS,
  SECTOR_AREAS,
  contributionTypeFor,
  programmesForArea,
  type DonationPrefill,
} from "@/content/donationContent";
import { ORG } from "@/components/documents/orgDetails";
import { amountInWords } from "@/components/documents/docUtils";
import { donorTierFor } from "@/components/documents/donorTier";
import { useAllPatients } from "@/services/patientService";
import type { Patient } from "@/content/patients";
import { uploadSingleFile } from "@/services/uploadService";
import { openRazorpayModal } from "@/utils/razorpay";
import {
  blockNonDigitsOnKeyDown,
  blockNumbersOnKeyDown,
  sanitizeDigits,
  sanitizeName,
} from "@/utils/formValidation";
import { DonationConfirmation, type DonationOutcome } from "./DonationConfirmation";
import { donorDisplayName, type DonationValues } from "./donationModel";

// ============================================================================
// State
// ============================================================================

type FileKey = "panCard" | "photo" | "orgLogo";
type Files = Record<FileKey, UploadedFile | null>;

const INITIAL: DonationValues = {
  supportArea: GENERAL_SUPPORT,
  programme: "",
  patientSlug: "",
  patientName: "",
  supportTarget: "programme",
  amountPreset: "5000",
  amount: "5000",
  purposeDetails: "",
  donorCategory: DONOR_INDIVIDUAL,
  fullName: "",
  orgName: "",
  orgType: "",
  contactPerson: "",
  designation: "",
  countryCode: "+91",
  phone: "",
  whatsappCode: "+91",
  whatsapp: "",
  email: "",
  country: "India",
  state: "",
  city: "",
  address: "",
  pin: "",
  documentation: "",
  legalName: "",
  pan: "",
  hearAbout: "",
  comments: "",
  recognition: "",
  displayOrgName: "",
  logoAuthorised: false,
  declAccurate: false,
  declPolicy: false,
  declTax: false,
  declIndian: false,
  optUpdates: false,
};

/**
 * What the donation is for. It comes from the link the donor arrived by, or is General Support: a choice left
 * over from an earlier visit is never brought back, unlike the donor's own details.
 */
function supportChoice(prefill?: DonationPrefill): Partial<DonationValues> {
  const { supportArea, programme, patientSlug, patientName, supportTarget, purposeDetails } = INITIAL;
  const { contextLabel: _c, ...fields } = prefill || {};
  return {
    ...{ supportArea, programme, patientSlug, patientName, supportTarget, purposeDetails },
    ...Object.fromEntries(Object.entries(fields).filter(([, x]) => x !== undefined)),
    ...(prefill?.amount
      ? { amountPreset: PRESET_AMOUNTS.includes(Number(prefill.amount)) ? prefill.amount : "Other" }
      : {}),
  };
}

const NO_FILES: Files = { panCard: null, photo: null, orgLogo: null };

/** v2: single support area, no contribution type or frequency. */
const DRAFT_KEY = "islah_donation_draft_v2";
/** Never kept in the browser draft. */
const PRIVATE_KEYS: (keyof DonationValues)[] = ["pan"];

const STEPS = [
  { title: "Contribution", intro: "Choose what you would like to support and how much." },
  {
    title: "Donor Details",
    intro: "Tell us who the contribution is from and the receipt you need.",
  },
  {
    title: "Preferences & Consent",
    intro: "Recognition, communication and the required declarations.",
  },
  { title: "Review & Pay", intro: "Check your details. You can edit any section before paying." },
];
const LAST = STEPS.length - 1;

const OTHER_AMOUNT = "Other Amount";
const presetLabel = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const PRESET_OPTIONS = [...PRESET_AMOUNTS.map(presetLabel), OTHER_AMOUNT];

const fmtINR = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const isIndia = (v: DonationValues) => (v.country || "India") === "India";
const isOrg = (v: DonationValues) => v.donorCategory === DONOR_ORGANISATION;

// ============================================================================
// Derived labels (review, receipt, payload)
// ============================================================================

const LEFT_TO_ISLAH = "Left to ISLAH — where the need is greatest";

function programmeLabel(v: DonationValues) {
  return v.programme || LEFT_TO_ISLAH;
}

/** Short purpose used on the receipt and acknowledgement card. */
function purposeLabel(v: DonationValues) {
  if (v.patientSlug && v.patientName) return `Medical support for ${v.patientName}`;
  if (v.programme) return v.programme;
  if (SECTOR_AREAS.includes(v.supportArea)) return v.supportArea;
  if (v.supportArea === NON_RECURRING_SUPPORT) return NON_RECURRING_SUPPORT;
  return "General Support — ISLAH Programmes";
}

// ============================================================================
// Validation
// ============================================================================

const TARGET_PROGRAMME = "A programme";
const TARGET_PATIENT = "A specific patient";

function validateStep(step: number, v: DonationValues, files: Files, nameKnown = false): FieldErrors {
  const e: FieldErrors = {};
  const need = (key: string, ok: boolean, msg: string) => {
    if (!ok && !e[key]) e[key] = msg;
  };

  if (step === 0) {
    need("supportArea", Boolean(v.supportArea), "Please select a support area.");
    if (v.supportArea === HEALTHCARE_AREA && v.supportTarget === "patient")
      need(
        "patientSlug",
        Boolean(v.patientSlug),
        "Search for and choose a patient, or choose “A programme” instead.",
      );
    const amount = Number(v.amount);
    if (!v.amount || !amount) e.amount = "Please enter your donation amount.";
    else if (amount < MIN_DONATION)
      e.amount = `The minimum online donation is ${fmtINR(MIN_DONATION)}.`;
    else if (amount > MAX_ONLINE_DONATION)
      e.amount = `For contributions above ${fmtINR(MAX_ONLINE_DONATION)}, please use bank transfer or contact us.`;
  }

  if (step === 1) {
    const org = isOrg(v);
    if (org) {
      need(
        "orgName",
        v.orgName.trim().length >= 3,
        "Please enter the organisation / institution name.",
      );
      need(
        "contactPerson",
        v.contactPerson.trim().length >= 3,
        "Please enter the full name (at least 3 letters).",
      );
    } else {
      need(
        "fullName",
        nameKnown || v.fullName.trim().length >= 3,
        "Please enter the full name (at least 3 letters).",
      );
    }
    if (!v.phone) e.phone = "Please fill in this field.";
    else if (!isValidPhone(v.countryCode, v.phone))
      e.phone = phoneError(v.countryCode, v.phone) ?? "Enter a valid mobile number.";
    if (!org && v.whatsapp && !isValidPhone(v.whatsappCode, v.whatsapp))
      e.whatsapp = phoneError(v.whatsappCode, v.whatsapp) ?? "Enter a valid WhatsApp number.";
    if (!v.email.trim()) e.email = "Please fill in this field.";
    else if (!EMAIL_RE.test(v.email.trim()))
      e.email = "Enter a valid email address, e.g. name@example.com.";

    const tax = v.documentation === "tax";
    need("country", Boolean(v.country), "Please select an option.");
    need(
      "state",
      Boolean(v.state.trim()),
      isIndia(v) ? "Please select an option." : "Please fill in this field.",
    );
    need("city", Boolean(v.city.trim()), "Please select or type your city / district.");
    if (tax)
      need("address", v.address.trim().length >= 10, "Please enter your complete postal address.");
    if (tax || v.pin) {
      if (!v.pin) e.pin = "Please fill in this field.";
      else if (isIndia(v) ? !/^\d{6}$/.test(v.pin) : !/^[A-Za-z0-9 -]{3,10}$/.test(v.pin))
        e.pin = isIndia(v) ? "PIN code must be 6 digits." : "Enter a valid postal code.";
    }

    need("documentation", Boolean(v.documentation), "Please select an option.");
    if (tax) {
      need(
        "legalName",
        v.legalName.trim().length >= 3,
        "Please enter the full legal name (as on PAN).",
      );
      const pan = v.pan.toUpperCase();
      if (!pan) e.pan = "Please enter the donor's PAN.";
      else if (pan.length !== 10)
        e.pan = "PAN has 10 characters: 5 letters, 4 digits and 1 letter (e.g. ABCPE1234F).";
      else if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))
        e.pan = "PAN format is 5 letters, then 4 digits, then 1 letter (e.g. ABCPE1234F).";
      else if (!PAN_RE.test(pan))
        e.pan =
          "This PAN is not valid. The 4th letter must be a valid holder type (e.g. P individual, C company, F firm, T trust, H HUF) and the digits cannot be 0000.";
      else if (pan === ORG.pan) e.pan = "This is ISLAH's PAN. Please enter the donor's own PAN.";
    }
  }

  if (step === 2) {
    need("recognition", Boolean(v.recognition), "Please select an option.");
    if (v.recognition === "public" && isOrg(v) && files.orgLogo)
      need(
        "logoAuthorised",
        v.logoAuthorised,
        "Please confirm you are authorised to permit logo use.",
      );
    need("declAccurate", v.declAccurate, "Required");
    need("declPolicy", v.declPolicy, "Required");
    need("declTax", v.declTax, "Required");
    need("declIndian", v.declIndian, "Required");
  }
  return e;
}

// ============================================================================
// Component
// ============================================================================

export function DonationForm({
  prefill,
  id = "donation-form-card",
}: {
  prefill?: DonationPrefill;
  id?: string;
}) {
  const [v, setValues] = useState<DonationValues>(INITIAL);
  const [files, setFiles] = useState<Files>(NO_FILES);
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payNotice, setPayNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [outcome, setOutcome] = useState<DonationOutcome | null>(null);
  // A known mobile number or email brings its account's name with it.
  const account = useAccountName(
    {
      phone: isValidPhone(v.countryCode, v.phone) ? v.phone : "",
      email: EMAIL_RE.test(v.email.trim()) ? v.email.trim() : "",
    },
    !isOrg(v),
  );
  const donorNameShown = account?.name ?? donorDisplayName(v);
  /** The name to fill in elsewhere: never a masked one. */
  const donorNameFull = account ? (account.owner ? account.name : "") : donorDisplayName(v);
  const amountRef = useRef<HTMLInputElement>(null);

  const { patients: allPatients, loading: patientsLoading } = useAllPatients();
  // Open appeals only — plus the patient the donor arrived for, whatever their status.
  const patients = useMemo(
    () =>
      allPatients.filter(
        (p) =>
          ((p as Patient & { status?: string }).status ?? "Active") === "Active" ||
          p.slug === v.patientSlug,
      ),
    [allPatients, v.patientSlug],
  );
  const selectedPatient = patients.find((p) => p.slug === v.patientSlug);

  // A patient link or a restored draft with a patient opens the "specific patient" choice.
  useEffect(() => {
    if (v.patientSlug && v.supportTarget !== "patient")
      setValues((prev) => ({ ...prev, supportTarget: "patient" }));
  }, [v.patientSlug, v.supportTarget]);

  // A link may carry only the patient's slug: fill in the name once the list arrives.
  useEffect(() => {
    if (selectedPatient && v.patientName !== selectedPatient.name)
      setValues((prev) => ({ ...prev, patientName: selectedPatient.name }));
  }, [selectedPatient, v.patientName]);

  // ---------------------------------------------------------------- draft + prefill
  useEffect(() => {
    let next = INITIAL;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft?.values) {
          next = { ...INITIAL, ...draft.values };
          setSavedLabel("Draft restored");
        }
      }
    } catch {
      /* ignore */
    }
    setValues({ ...next, ...supportChoice(prefill) });
    setDraftReady(true);
    // The draft is read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Another donate link followed while the form is open ("Donate Now" after a programme's link, say).
  const link = JSON.stringify(prefill || {});
  const followed = useRef(link);
  useEffect(() => {
    if (followed.current === link) return;
    followed.current = link;
    setValues((prev) => ({ ...prev, ...supportChoice(JSON.parse(link)) }));
    setErrors({});
    setStep(0);
  }, [link]);

  const isDirty = useMemo(() => JSON.stringify(v) !== JSON.stringify(INITIAL), [v]);

  const saveDraft = (values: DonationValues) => {
    try {
      const safe: Partial<DonationValues> = { ...values };
      for (const k of PRIVATE_KEYS) delete safe[k];
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ values: safe }));
      setSavedLabel(
        `Draft saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      );
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!draftReady || !isDirty || outcome?.status === "success") return;
    const t = setTimeout(() => saveDraft(v), 800);
    return () => clearTimeout(t);
  }, [v, isDirty, draftReady, outcome]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  };

  const resetAll = (message?: string) => {
    clearDraft();
    setValues(INITIAL);
    setFiles(NO_FILES);
    setErrors({});
    setStep(0);
    setMaxStep(0);
    setSavedLabel(null);
    setPayNotice(null);
    setOutcome(null);
    if (message) toast.info(message);
  };

  // ---------------------------------------------------------------- setters
  const clearError = (...keys: string[]) =>
    setErrors((prev) => {
      if (!keys.some((k) => prev[k])) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });

  const set = <K extends keyof DonationValues>(key: K, value: DonationValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  };

  const patch = (changes: Partial<DonationValues>) => {
    setValues((prev) => ({ ...prev, ...changes }));
    clearError(...Object.keys(changes));
  };

  const setFile = (key: FileKey, file: UploadedFile | null) => {
    setFiles((prev) => ({ ...prev, [key]: file }));
    clearError(key);
  };

  /** Choosing a new area clears the programme and patient picked under the old one. */
  const setSupportArea = (area: string) => {
    if (area === v.supportArea) return;
    patch({
      supportArea: area,
      programme: "",
      patientSlug: "",
      patientName: "",
      supportTarget: "programme",
    });
  };

  /** A programme other than CLES cannot carry a patient choice. */
  const setProgramme = (programme: string) =>
    patch(
      programme === PATIENT_PROGRAMME
        ? { programme }
        : { programme, patientSlug: "", patientName: "" },
    );

  // ---------------------------------------------------------------- navigation
  const scrollToTop = () =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const showErrors = (e: FieldErrors) => {
    setErrors(e);
    const n = Object.keys(e).length;
    toast.error(`Please complete the ${n} highlighted field${n > 1 ? "s" : ""}.`);
    setTimeout(() => focusFirstError(e), 60);
  };

  const goTo = (target: number) => {
    setPayNotice(null);
    if (target < step) {
      setErrors({});
      setStep(target);
      scrollToTop();
      return;
    }
    for (let s = step; s < target; s++) {
      const e = validateStep(s, v, files, Boolean(account));
      if (Object.keys(e).length) {
        setStep(s);
        showErrors(e);
        return;
      }
    }
    saveDraft(v);
    setErrors({});
    setStep(target);
    setMaxStep((m) => Math.max(m, target));
    scrollToTop();
  };

  // ---------------------------------------------------------------- derived
  const amount = Number(v.amount) || 0;
  const tier = donorTierFor(amount);
  const isSectorArea = SECTOR_AREAS.includes(v.supportArea);
  /** Healthcare: a programme OR one specific patient, never both. */
  const setSupportTarget = (target: "programme" | "patient") => {
    if (target === v.supportTarget) return;
    patch(
      target === "patient"
        ? { supportTarget: "patient", programme: "" }
        : { supportTarget: "programme", programme: "", patientSlug: "", patientName: "" },
    );
  };

  const choosePatient = (p: Patient | null) => {
    if (!p) return patch({ patientSlug: "", patientName: "" });
    patch({ patientSlug: p.slug, patientName: p.name, programme: PATIENT_PROGRAMME });
  };
  const tax = v.documentation === "tax";
  const org = isOrg(v);

  // ---------------------------------------------------------------- payment
  // A ref, not state: a fast double click fires twice before the disabled button re-renders,
  // which would open two checkouts and could charge the payer twice.
  const payLockRef = useRef(false);
  const handlePay = async () => {
    if (payLockRef.current) return;
    payLockRef.current = true;
    try {
      await runHandlePay();
    } finally {
      payLockRef.current = false;
    }
  };

  const runHandlePay = async () => {
    for (let s = 0; s < LAST; s++) {
      const e = validateStep(s, v, files, Boolean(account));
      if (Object.keys(e).length) {
        setStep(s);
        showErrors(e);
        return;
      }
    }

    setPaying(true);
    setPayNotice(null);
    // The server saves the account's name; a masked one is not sent.
    const donorName = donorNameFull || undefined;
    const purpose = purposeLabel(v);
    const financialType = isSectorArea ? v.supportArea : "General Donation";
    const workAreaId = isSectorArea ? AREA_WORK_CODES[v.supportArea] : undefined;
    // Razorpay allows 15 notes of up to 256 characters each.
    const gatewayNotes = Object.fromEntries(
      Object.entries({
        donorName,
        donorType: org ? "Corporate" : "Individual",
        email: v.email.trim(),
        phone: v.phone,
        countryCode: v.countryCode,
        city: v.city.trim(),
        state: v.state.trim(),
        financialType,
        cause: purpose,
        workAreaId,
        patientSlug: v.patientSlug,
        frequency: "One Time",
        pan: tax ? v.pan.toUpperCase() : undefined,
      })
        .filter(([, x]) => x)
        .map(([k, x]) => [k, String(x).slice(0, 250)]),
    );

    // Sent with the order as well, so the receipt is complete even if this page is closed right after paying.
    const donationData = {
      donorName: (tax && v.legalName.trim()) || donorName || "Supporter",
      donorType: org ? "Corporate" : "Individual",
      email: v.email.trim(),
      phone: v.phone,
      countryCode: v.countryCode,
      address: v.address.trim() || [v.city, v.state].filter(Boolean).join(", "),
      city: v.city.trim(),
      state: v.state.trim(),
      pincode: v.pin,
      financialType,
      workAreaId,
      frequency: "One Time",
      reminder: "None" as const,
      recurringPledge: false,
      amount,
      taxExemption: tax,
      pan: tax ? v.pan.toUpperCase() : undefined,
      patientSlug: v.patientSlug || undefined,
      websiteConsent: v.recognition === "public" ? "Yes" : "No",
      isPublicConsent: v.recognition === "public",
      metadata: {
        source: "donation-form-v2",
        contributionType: contributionTypeFor(v),
        supportAreas: [v.supportArea],
        programmeChoice: v.programme ? "Specific Programme" : LEFT_TO_ISLAH,
        programmes: v.programme ? [v.programme] : [],
        purpose,
        purposeDetails: v.purposeDetails.trim(),
        patientName: v.patientSlug ? v.patientName : undefined,
        donorCategory: v.donorCategory,
        fullName: org ? undefined : donorName,
        organisation: org
          ? {
              name: v.orgName.trim(),
              type: v.orgType,
              contactPerson: v.contactPerson.trim(),
              designation: v.designation.trim(),
            }
          : undefined,
        whatsapp: !org && v.whatsapp ? `${v.whatsappCode} ${v.whatsapp}` : undefined,
        country: v.country,
        documentation: v.documentation,
        legalName: tax ? v.legalName.trim() : undefined,
        hearAbout: v.hearAbout,
        comments: v.comments.trim(),
        recognition: v.recognition,
        displayOrgName: v.recognition === "public" ? v.displayOrgName.trim() : undefined,
        recognitionLevel: tier.label,
        communicationConsent: v.optUpdates,
        declarations: {
          accurate: v.declAccurate,
          policy: v.declPolicy,
          taxUnderstanding: v.declTax,
          indianContribution: v.declIndian,
        },
      },
    };

    let payment: Awaited<ReturnType<typeof openRazorpayModal>>;
    try {
      const { createPaymentOrder } = await import("@/services/donationService");
      const order = await createPaymentOrder({
        amount,
        receipt: `don_${Date.now()}`,
        notes: { purpose: "donation", ...gatewayNotes },
        donationData,
      });
      if (!order?.order_id) throw new Error(order?.message || "Could not start the payment.");

      payment = await openRazorpayModal({
        orderId: order.order_id,
        amount: order.amount,
        keyId: order.key_id,
        name: ORG.name,
        description: `Donation — ${purpose}`.slice(0, 250),
        prefill: { name: donorName, email: v.email.trim(), contact: `${v.countryCode}${v.phone}` },
        // Razorpay's webhook builds a backup record from these if verification never completes.
        notes: { purpose: "donation", ...gatewayNotes },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setPaying(false);
      if (/cancelled by user/i.test(msg)) {
        setPayNotice({
          tone: "info",
          text: "Payment was not completed and no money was deducted. Your details are saved — you can try again.",
        });
      } else if (/order|start the payment|network|fetch|load/i.test(msg) || !msg) {
        setPayNotice({
          tone: "error",
          text: `${msg || "We could not reach the payment gateway."} Please check your connection and try again — no money was deducted.`,
        });
      } else {
        setOutcome({ status: "failed", reason: msg });
        scrollToTop();
      }
      return;
    }

    // Payment captured by the gateway — store documents, then verify with ISLAH.
    const upload = async (key: FileKey, folder: string, isPrivate = false) => {
      const f = files[key];
      if (!f) return undefined;
      try {
        return (await uploadSingleFile(f.file, folder, isPrivate)).url;
      } catch (err) {
        console.warn(`Donation upload (${key}) failed:`, err);
        return undefined;
      }
    };
    const [panFileUrl, donorPhotoUrl, orgLogoUrl] = await Promise.all([
      tax ? upload("panCard", "donations/pan", true) : Promise.resolve(undefined),
      upload("photo", "donors/photos"),
      v.recognition === "public" && org
        ? upload("orgLogo", "donors/logos")
        : Promise.resolve(undefined),
    ]);

    const paidAt = new Date();
    const base: Omit<DonationOutcome, "status"> = {
      values: v,
      purpose,
      paymentId: payment.razorpay_payment_id,
      paidAt,
    };

    try {
      const { verifyPayment } = await import("@/services/donationService");
      const res = await verifyPayment({
        razorpay_order_id: payment.razorpay_order_id,
        razorpay_payment_id: payment.razorpay_payment_id,
        razorpay_signature: payment.razorpay_signature,
        donationData: { ...donationData, panFileUrl, donorPhotoUrl, metadata: { ...donationData.metadata, orgLogoUrl } },
      });
      if (!res?.success) throw new Error(res?.message || "Verification failed");

      const receiptNo: string | undefined = res.receiptNo || res.entity?.receiptNo;
      const entityRef: unknown = res.entity?.donationNo;
      const reference =
        res.donationRef ||
        (typeof entityRef === "string" && entityRef.startsWith("ISLAH-DON") ? entityRef : "") ||
        `ISLAH-DON-${paidAt.getFullYear()}-${payment.razorpay_payment_id.slice(-5).toUpperCase()}`;
      clearDraft();
      const certificateNo: string | undefined = res.entity?.certificateNo;
      setOutcome({
        ...base,
        status: "success",
        reference,
        receiptNo,
        certificateNo,
        donorName: res.accountName || donorName,
      });
      toast.success("Payment received. Thank you for supporting ISLAH!");
    } catch (err) {
      console.error("Donation verification error:", err);
      setOutcome({ ...base, status: "pending" });
    } finally {
      setPaying(false);
      scrollToTop();
    }
  };

  // ==========================================================================
  // Render: outcome
  // ==========================================================================
  if (outcome) {
    return (
      <div id={id} className="scroll-mt-24">
        <DonationConfirmation
          outcome={outcome}
          onRetry={() => {
            setOutcome(null);
            setStep(LAST);
          }}
          onDonateAgain={() => resetAll()}
        />
      </div>
    );
  }

  // ==========================================================================
  // Render helpers
  // ==========================================================================
  const block = (
    title: string,
    desc: string | undefined,
    children: React.ReactNode,
    first = false,
  ) => (
    <div className={first ? "space-y-4" : "pt-6 mt-6 border-t border-slate-200 space-y-4"}>
      <SubHeading title={title} desc={desc} />
      {children}
    </div>
  );
  const grid = (children: React.ReactNode, cols: 2 | 3 = 2) => (
    <div
      className={`grid gap-x-4 gap-y-4 ${cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"}`}
    >
      {children}
    </div>
  );
  const textInput = (
    key: keyof DonationValues,
    opts: {
      placeholder?: string;
      type?: string;
      maxLength?: number;
      name?: boolean;
      upper?: boolean;
    } = {},
  ) => (
    <>
    <input
      type={opts.type ?? "text"}
      value={String(v[key] ?? "")}
      maxLength={opts.maxLength ?? 150}
      placeholder={opts.placeholder}
      onKeyDown={opts.name ? blockNumbersOnKeyDown : undefined}
      onChange={(e) => {
        let next = e.target.value;
        if (opts.name) next = sanitizeName(next);
        if (opts.upper) next = next.toUpperCase().replace(/[^A-Z0-9]/g, "");
        set(key, next as never);
      }}
      className={`${inputClass(Boolean(errors[key]))} ${opts.upper ? "uppercase font-mono tracking-wider" : ""}`}
    />
    {(opts.name || /^(legalName|orgName|displayOrgName)$/.test(key)) && <EnglishName value={String(v[key] ?? "")} organisation={/^(legalName|orgName|displayOrgName)$/.test(key)} />}
    </>
  );
  const err = (key: string) => errors[key];

  // ==========================================================================
  // Steps
  // ==========================================================================
  const stepContribution = (
    <>
      {block(
        "01 — Contribution Details",
        undefined,
        <>
          <Field
            name="supportArea"
            label="Preferred Support Area"
            required
            hint="Choosing a programme is optional. Without one, ISLAH uses your contribution where it is needed most."
            error={err("supportArea")}
          >
            <SupportAreaPicker
              value={v.supportArea}
              onChange={setSupportArea}
              hasError={Boolean(err("supportArea"))}
              renderDetails={(area) => {
                const programmes = programmesForArea(area);
                if (!programmes.length) return null;
                const isHealthcare = area === HEALTHCARE_AREA;
                const patientMode = isHealthcare && v.supportTarget === "patient";
                return (
                  <div className="space-y-3">
                    {isHealthcare && (
                      <div>
                        <span className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                          Direct your contribution to
                        </span>
                        <RadioPills
                          options={[TARGET_PROGRAMME, TARGET_PATIENT]}
                          value={patientMode ? TARGET_PATIENT : TARGET_PROGRAMME}
                          onChange={(x) =>
                            setSupportTarget(x === TARGET_PATIENT ? "patient" : "programme")
                          }
                        />
                      </div>
                    )}
                    {!patientMode && (
                      <label className="block">
                        <span className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                          Programme <span className="font-normal text-slate-500">(Optional)</span>
                        </span>
                        <select
                          value={v.programme}
                          onChange={(e) => setProgramme(e.target.value)}
                          className={inputClass(false)}
                        >
                          <option value="">Any programme (ISLAH decides)</option>
                          {programmes.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {patientMode && (
                      <Field
                        name="patientSlug"
                        label="Patient"
                        required
                        error={err("patientSlug")}
                        hint={`Your contribution goes to this patient's verified treatment under ${PATIENT_PROGRAMME}.`}
                      >
                        <PatientPicker
                          patients={patients}
                          loading={patientsLoading}
                          value={v.patientSlug}
                          onChange={choosePatient}
                          hasError={Boolean(err("patientSlug"))}
                        />
                      </Field>
                    )}
                    {patientMode && selectedPatient && (
                      <p className="text-sm text-slate-600 leading-relaxed">
                        If {selectedPatient.name}'s verified need is already met, ISLAH will use
                        your contribution for other patients under the same programme, in line
                        with its{" "}
                        <Link
                          to="/donation-policy"
                          target="_blank"
                          className="text-brand-orange font-semibold underline underline-offset-2"
                        >
                          Donation Policy
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                );
              }}
            />
          </Field>
        </>,
        true,
      )}

      {block(
        "Donation Amount",
        "Online donations are one-time payments. Choose a suggested amount or enter your own.",
        <>
          <Field
            name="amount"
            label="Donation Amount (₹)"
            required
            error={err("amount")}
            hint={
              amount >= MIN_DONATION ? (
                <>
                  {amountInWords(amount)} ·{" "}
                  <span className="font-semibold text-[#071527]">{tier.label}</span> recognition
                </>
              ) : (
                `Minimum ${fmtINR(MIN_DONATION)}.`
              )
            }
          >
            <div className="space-y-2">
              <RadioPills
                options={PRESET_OPTIONS}
                value={
                  v.amountPreset !== "Other" && PRESET_AMOUNTS.includes(amount)
                    ? presetLabel(amount)
                    : OTHER_AMOUNT
                }
                onChange={(label) => {
                  if (label === OTHER_AMOUNT) {
                    set("amountPreset", "Other");
                    setTimeout(() => amountRef.current?.focus(), 0);
                    return;
                  }
                  const n = PRESET_AMOUNTS[PRESET_OPTIONS.indexOf(label)];
                  patch({ amountPreset: String(n), amount: String(n) });
                }}
              />
              <div className="relative sm:max-w-xs">
                <span className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500">
                  ₹
                </span>
                <input
                  ref={amountRef}
                  type="text"
                  inputMode="numeric"
                  value={v.amount}
                  maxLength={7}
                  placeholder="Enter your donation amount"
                  onKeyDown={blockNonDigitsOnKeyDown}
                  onChange={(e) =>
                    patch({ amount: sanitizeDigits(e.target.value, 7), amountPreset: "Other" })
                  }
                  className={`${inputClass(Boolean(err("amount")))} !pl-8 font-semibold`}
                />
              </div>
            </div>
          </Field>

          <Field name="purposeDetails" label="Additional Purpose Details" optional>
            <textarea
              rows={3}
              maxLength={1000}
              value={v.purposeDetails}
              onChange={(e) => set("purposeDetails", e.target.value)}
              placeholder="Please describe any specific purpose or initiative you would like your contribution to support."
              className={`${inputClass(false)} resize-y`}
            />
          </Field>
        </>,
      )}
    </>
  );

  const stepDonor = (
    <>
      {block(
        "02 — Donor Information",
        undefined,
        <>
          <Field name="donorCategory" label="Donor Category" required>
            <RadioPills
              options={DONOR_CATEGORIES}
              value={v.donorCategory}
              onChange={(x) => set("donorCategory", x)}
            />
          </Field>
          {grid(
            org ? (
              <>
                <Field
                  name="orgName"
                  label="Organisation / Institution Name"
                  required
                  error={err("orgName")}
                  className="sm:col-span-2"
                >
                  {textInput("orgName", { placeholder: "Registered name", maxLength: 120 })}
                </Field>
                <Field name="orgType" label="Organisation Type" optional>
                  <SelectInput
                    value={v.orgType}
                    onChange={(x) => set("orgType", x)}
                    options={ORGANISATION_TYPES}
                    placeholder="Select type"
                  />
                </Field>
                <Field
                  name="contactPerson"
                  label="Authorised Contact Person"
                  required
                  error={err("contactPerson")}
                >
                  {textInput("contactPerson", {
                    placeholder: "Full name",
                    maxLength: 60,
                    name: true,
                  })}
                </Field>
                <Field name="designation" label="Designation / Role" optional>
                  {textInput("designation", { placeholder: "e.g. CSR Manager", maxLength: 80 })}
                </Field>
                <Field
                  name="phone"
                  label="Mobile Number with Country Code"
                  required
                  error={err("phone")}
                >
                  <PhoneInput
                    countryCode={v.countryCode}
                    onCountryCodeChange={(c) => set("countryCode", c)}
                    value={v.phone}
                    onChange={(p) => set("phone", p)}
                    hasError={Boolean(err("phone"))}
                  />
                </Field>
                <Field name="email" label="Email Address" required error={err("email")}>
                  {textInput("email", { type: "email", placeholder: "name@organisation.org" })}
                </Field>
                <Field
                  name="photo"
                  label="Photo"
                  optional
                  hint="Used only with your recognition choice."
                >
                  <FileUpload
                    value={files.photo}
                    onChange={(f) => setFile("photo", f)}
                    accept="image/*"
                    imageOnly
                  />
                </Field>
              </>
            ) : (
              <>
                <Field
                  name="phone"
                  label="Mobile Number with Country Code"
                  required
                  error={err("phone")}
                >
                  <PhoneInput
                    countryCode={v.countryCode}
                    onCountryCodeChange={(c) => set("countryCode", c)}
                    value={v.phone}
                    onChange={(p) => set("phone", p)}
                    hasError={Boolean(err("phone"))}
                  />
                </Field>
                <Field name="email" label="Email Address" required error={err("email")}>
                  {textInput("email", { type: "email", placeholder: "name@example.com" })}
                </Field>
                <Field
                  name="fullName"
                  label="Full Name"
                  required
                  error={err("fullName")}
                  className="sm:col-span-2"
                >
                  {account ? (
                    <LockedName account={account} />
                  ) : (
                    textInput("fullName", {
                      placeholder: "Your full name",
                      maxLength: 60,
                      name: true,
                    })
                  )}
                </Field>
                <Field
                  name="whatsapp"
                  label="WhatsApp Number"
                  optional
                  hint="Only if different from your mobile number."
                  error={err("whatsapp")}
                >
                  <PhoneInput
                    countryCode={v.whatsappCode}
                    onCountryCodeChange={(c) => set("whatsappCode", c)}
                    value={v.whatsapp}
                    onChange={(p) => set("whatsapp", p)}
                    hasError={Boolean(err("whatsapp"))}
                  />
                </Field>
                <Field
                  name="photo"
                  label="Photo"
                  optional
                  hint="Used only with your recognition choice."
                >
                  <FileUpload
                    value={files.photo}
                    onChange={(f) => setFile("photo", f)}
                    accept="image/*"
                    imageOnly
                  />
                </Field>
              </>
            ),
          )}
        </>,
        true,
      )}

      {block(
        "Address Details",
        tax
          ? "A complete postal address is required for tax-deduction documentation."
          : "We only collect the address needed for administration and your receipt.",
        grid(
          <>
            <Field
              name="country"
              label="Country"
              required
              error={err("country")}
              hint={
                !isIndia(v)
                  ? "ISLAH can currently accept contributions only from Indian citizens (FCRA registration is in progress). Indian citizens living abroad may continue."
                  : undefined
              }
            >
              <SelectInput
                value={v.country}
                onChange={(x) => patch({ country: x, state: "", city: "", pin: "" })}
                options={COUNTRIES}
                hasError={Boolean(err("country"))}
              />
            </Field>
            <Field name="state" label="State / Union Territory" required error={err("state")}>
              {isIndia(v) ? (
                <SelectInput
                  value={v.state}
                  onChange={(x) => patch({ state: x, city: x !== v.state ? "" : v.city })}
                  options={INDIAN_STATES}
                  placeholder="Select state / UT"
                  hasError={Boolean(err("state"))}
                />
              ) : (
                textInput("state", { placeholder: "State / province / region", maxLength: 80 })
              )}
            </Field>
            <Field name="city" label="City / District" required error={err("city")}>
              <CityField
                state={v.state}
                isIndia={isIndia(v)}
                value={v.city}
                onChange={(x) => set("city", x)}
                hasError={Boolean(err("city"))}
              />
            </Field>
            <Field
              name="address"
              label={tax ? "Complete Postal Address" : "Address"}
              required={tax}
              optional={!tax}
              error={err("address")}
              className="sm:col-span-2"
            >
              {textInput("address", {
                placeholder: "House / street, locality, landmark",
                maxLength: 250,
              })}
            </Field>
            <Field
              name="pin"
              label="PIN / Postal Code"
              required={tax}
              optional={!tax}
              error={err("pin")}
            >
              <input
                type="text"
                inputMode={isIndia(v) ? "numeric" : undefined}
                value={v.pin}
                maxLength={isIndia(v) ? 6 : 10}
                placeholder={isIndia(v) ? "6-digit PIN" : "Postal code"}
                onKeyDown={isIndia(v) ? blockNonDigitsOnKeyDown : undefined}
                onChange={(e) =>
                  set(
                    "pin",
                    isIndia(v) ? sanitizeDigits(e.target.value, 6) : e.target.value.toUpperCase(),
                  )
                }
                className={inputClass(Boolean(err("pin")))}
              />
            </Field>
          </>,
          3,
        ),
      )}

      {block(
        "03 — Receipt & Tax Documentation",
        undefined,
        <>
          <Field
            name="documentation"
            label="Documentation Preference"
            required
            error={err("documentation")}
          >
            <RadioCards
              options={DOCUMENTATION_OPTIONS}
              value={v.documentation}
              onChange={(x) => {
                const changes: Partial<DonationValues> = { documentation: x };
                if (x === "tax" && !v.legalName) changes.legalName = donorNameFull;
                patch(changes);
              }}
              hasError={Boolean(err("documentation"))}
            />
          </Field>
          <p className="text-xs text-slate-600 leading-snug">
            Tax-related documentation is subject to ISLAH's eligibility, applicable registration or
            approval status, the nature of the contribution and the legal requirements in force.
          </p>

          {tax && (
            <div className="rounded-lg border border-orange-200 bg-orange-50/40 p-3.5 space-y-3.5">
              {grid(
                <>
                  <Field
                    name="legalName"
                    label="Donor's Full Legal Name"
                    required
                    hint="As it appears on the PAN."
                    error={err("legalName")}
                  >
                    {textInput("legalName", {
                      placeholder: "Full legal name",
                      maxLength: 120,
                      name: !org,
                    })}
                  </Field>
                  <Field
                    name="pan"
                    label="Donor's PAN"
                    required
                    hint="10 characters: 5 letters, 4 digits, 1 letter. Enter the donor's own PAN, not ISLAH's."
                    error={err("pan")}
                  >
                    {textInput("pan", { placeholder: "ABCPE1234F", maxLength: 10, upper: true })}
                  </Field>
                  <Field
                    name="panCard"
                    label="PAN Card"
                    optional
                    hint="Not required. Upload only if ISLAH asks for it for verification. Stored privately."
                    className="sm:col-span-2"
                  >
                    <FileUpload
                      value={files.panCard}
                      onChange={(f) => setFile("panCard", f)}
                      accept="application/pdf,image/jpeg,image/png"
                    />
                  </Field>
                </>,
              )}
              <p className="text-xs text-slate-600 leading-snug">
                Your postal address, city, state, country and PIN above are used on the tax
                documentation. ISLAH provides tax-related documentation only where legally
                authorised and the relevant conditions are satisfied. A donation does not
                automatically qualify for a tax deduction.
              </p>
            </div>
          )}
        </>,
      )}

    </>
  );

  const stepPreferences = (
    <>
      {block(
        "04 — Additional Information",
        undefined,
        grid(
          <>
            <Field name="hearAbout" label="How did you hear about ISLAH?" optional>
              <SelectInput
                value={v.hearAbout}
                onChange={(x) => set("hearAbout", x)}
                options={HEAR_ABOUT_OPTIONS}
                placeholder="Select an option"
              />
            </Field>
            <Field name="comments" label="Additional Comments" optional className="sm:col-span-2">
              <textarea
                rows={3}
                maxLength={1000}
                value={v.comments}
                onChange={(e) => set("comments", e.target.value)}
                placeholder="Share any relevant information about your contribution or the initiative you wish to support."
                className={`${inputClass(false)} resize-y`}
              />
            </Field>
          </>,
        ),
        true,
      )}

      {block(
        "05 — Donor Recognition & Privacy",
        "Public recognition is optional and does not affect the ability to donate. Donor contact details and transaction information will not be published.",
        <>
          <Field
            name="recognition"
            label="Would you like ISLAH to recognise your contribution publicly?"
            required
            error={err("recognition")}
          >
            <RadioCards
              options={RECOGNITION_OPTIONS}
              value={v.recognition}
              onChange={(x) => set("recognition", x)}
              hasError={Boolean(err("recognition"))}
            />
          </Field>
          {org && v.recognition === "public" && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-3.5">
              <p className="text-xs font-semibold text-[#071527]">
                Optional Public Listing Details
              </p>
              {grid(
                <>
                  {org && (
                    <Field name="displayOrgName" label="Organisation Name" optional>
                      {textInput("displayOrgName", {
                        placeholder: v.orgName || "Organisation name",
                        maxLength: 120,
                      })}
                    </Field>
                  )}
                  {org && (
                    <Field
                      name="orgLogo"
                      label="Organisation Logo"
                      optional
                      hint="Logo use requires appropriate permission."
                      className="sm:col-span-2"
                    >
                      <FileUpload
                        value={files.orgLogo}
                        onChange={(f) => {
                          setFile("orgLogo", f);
                          if (!f) set("logoAuthorised", false);
                        }}
                        accept="image/png,image/jpeg,image/webp"
                        imageOnly
                      />
                    </Field>
                  )}
                </>,
              )}
              {org && files.orgLogo && (
                <div id="field-logoAuthorised" className="scroll-mt-28">
                  <CheckboxRow
                    checked={v.logoAuthorised}
                    onChange={(c) => set("logoAuthorised", c)}
                    required
                    hasError={Boolean(err("logoAuthorised"))}
                  >
                    I confirm that I am authorised to permit ISLAH to display this logo for donor
                    recognition.
                  </CheckboxRow>
                </div>
              )}
            </div>
          )}
        </>,
      )}

      {block(
        "06 — Declaration & Consent",
        "Mandatory declarations",
        <div className="space-y-1">
          {(
            [
              [
                "declAccurate",
                <>
                  I confirm that the information provided in this form is accurate to the best of my
                  knowledge and that I am authorised to make this contribution, where applicable.
                </>,
              ],
              [
                "declPolicy",
                <>
                  I have read and agree to ISLAH's{" "}
                  <Link
                    to="/donation-policy"
                    target="_blank"
                    onClick={(e) => e.stopPropagation()}
                    className="text-brand-orange font-semibold underline underline-offset-2"
                  >
                    Donation Policy
                  </Link>{" "}
                  and{" "}
                  <Link
                    to="/terms-and-conditions"
                    target="_blank"
                    onClick={(e) => e.stopPropagation()}
                    className="text-brand-orange font-semibold underline underline-offset-2"
                  >
                    Terms of Use
                  </Link>
                  .
                </>,
              ],
              [
                "declTax",
                <>
                  I understand that any tax-related documentation or benefit is subject to ISLAH's
                  eligibility and applicable legal requirements.
                </>,
              ],
              [
                "declIndian",
                <>
                  I am an Indian citizen and this contribution is made from my own / my
                  organisation's Indian funds. (ISLAH cannot yet accept foreign contributions under
                  FCRA.)
                </>,
              ],
            ] as const
          ).map(([key, text]) => (
            <div key={key} id={`field-${key}`} className="scroll-mt-28">
              <CheckboxRow
                checked={v[key]}
                onChange={(c) => set(key, c)}
                required
                hasError={Boolean(err(key))}
              >
                {text}
              </CheckboxRow>
            </div>
          ))}
          <p className="text-[13px] font-semibold text-[#071527] pt-3">
            Optional Communication Preference
          </p>
          <CheckboxRow checked={v.optUpdates} onChange={(c) => set("optUpdates", c)}>
            <span className="text-slate-600">
              I would like to receive updates about ISLAH's programmes, donation opportunities and
              community impact.
            </span>
          </CheckboxRow>
        </div>,
      )}
    </>
  );

  const reviewRows: { step: number; title: string; rows: [string, string][] }[] = [
    {
      step: 1,
      title: "Donor",
      rows: [
        ["Donor Name", donorNameShown],
        ["Donor Category", org ? "Organisation" : "Individual"],
        ["Donor Acknowledgement", tier.label],
        ["Receipt Email", v.email.trim()],
        [
          "Documentation Preference",
          DOCUMENTATION_OPTIONS.find((o) => o.id === v.documentation)?.title ?? "",
        ],
      ],
    },
    {
      step: 0,
      title: "Contribution",
      rows: [
        ["Support Area", v.supportArea],
        ["Programme / Initiative", programmeLabel(v)],
        ["Patient / Beneficiary", v.patientSlug ? v.patientName || "Selected patient" : ""],
        ["Donation Purpose", v.purposeDetails.trim() || purposeLabel(v)],
      ],
    },
    {
      step: 2,
      title: "Preferences",
      rows: [
        ["Recognition Preference", v.recognition ? RECOGNITION_LABEL[v.recognition] : ""],
        ...(v.recognition === "public"
          ? ([["Name Shown", (org && v.displayOrgName.trim()) || donorNameShown]] as [string, string][])
          : []),
        ["Programme Updates", v.optUpdates ? "Yes" : "No"],
      ],
    },
  ];

  const stepReview = (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Donation Summary
          </h4>
        </div>
        <div className="divide-y divide-slate-100">
          {reviewRows.map((g) => (
            <div key={g.title} className="p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[13px] font-bold uppercase tracking-wider text-brand-orange">
                  {g.title}
                </span>
                <button
                  type="button"
                  onClick={() => goTo(g.step)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-orange hover:text-orange-700 px-1.5 py-0.5 rounded hover:bg-orange-50 transition"
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
              </div>
              <dl className="space-y-1.5">
                {g.rows
                  .filter(([, text]) => text)
                  .map(([label, text]) => (
                    <div key={label} className="flex justify-between gap-3 text-[13px] sm:text-sm">
                      <dt className="text-slate-500 shrink-0 max-w-[45%]">{label}</dt>
                      <dd data-personal className="text-slate-800 text-end min-w-0 break-words">{text}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          ))}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 space-y-1.5">
          <div className="flex justify-between text-[13px] sm:text-sm">
            <span className="text-slate-500">Donation Amount</span>
            <span className="text-slate-800">{fmtINR(amount)}</span>
          </div>
          <div className="flex justify-between text-[13px] sm:text-sm">
            <span className="text-slate-500">Additional charge to you</span>
            <span className="text-slate-800">₹0</span>
          </div>
          <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-200">
            <span className="text-xs font-bold uppercase tracking-wide text-[#071527]">
              Total Donation
            </span>
            <span className="text-lg font-bold text-[#071527]">{fmtINR(amount)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-[13px] sm:text-sm text-slate-700 leading-relaxed">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p>
          <strong className="font-semibold text-[#071527]">Payment gateway charges: </strong>
          {GATEWAY_FEE_DISCLAIMER} Your bank or card issuer may apply its own charges.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-slate-700 leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-px" />
        <span>
          Payment is processed by Razorpay, ISLAH's authorised payment gateway. ISLAH never collects
          or stores your card details, CVV, UPI PIN or banking passwords.
        </span>
      </div>

      {payNotice && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
            payNotice.tone === "error"
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-slate-50 border-slate-200 text-slate-700"
          }`}
        >
          <AlertCircle
            className={`w-4 h-4 shrink-0 mt-px ${payNotice.tone === "error" ? "text-red-600" : "text-slate-500"}`}
          />
          <span>{payNotice.text}</span>
        </div>
      )}
    </div>
  );

  const body = [stepContribution, stepDonor, stepPreferences, stepReview][step];
  const nextLabel = step < 2 ? "Save & Continue" : "Review Donation";

  // ==========================================================================
  // Render
  // ==========================================================================
  return (
    <div
      id={id}
      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden scroll-mt-24"
    >
      {/* Progress */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-6 py-3 flex items-center gap-2 sm:gap-4">
        <ol className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
          {STEPS.map((s, i) => {
            const isCurrent = step === i;
            const isDone = step > i;
            const reachable = i <= maxStep;
            return (
              <li key={s.title} className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  disabled={!reachable || isCurrent || paying}
                  onClick={() => goTo(i)}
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
                    {isDone ? <Check className="w-3.5 h-3.5" /> : i + 1}
                  </span>
                  <span className={`${isCurrent ? "inline" : "hidden lg:inline"} truncate`}>
                    {s.title}
                  </span>
                </button>
                {i < LAST && <span className="h-px w-3 sm:w-6 bg-slate-300 shrink-0" />}
              </li>
            );
          })}
        </ol>
        <div className="flex items-center gap-1.5 shrink-0">
          {savedLabel && (
            <span className="hidden xl:inline-flex items-center gap-1 text-[13px] text-emerald-700">
              <Save className="w-3 h-3" />
              {savedLabel}
            </span>
          )}
          {amount >= MIN_DONATION && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs text-slate-600">
              <span className="font-semibold text-[#071527]">{fmtINR(amount)}</span>
              <span className="text-slate-300">·</span>
              {tier.label}
            </span>
          )}
          {isDirty && !paying && (
            <button
              type="button"
              onClick={() => resetAll("Form cleared.")}
              title="Clear form"
              className="p-1.5 rounded text-slate-400 hover:text-red-500 hover:bg-white transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="px-4 py-5 sm:p-7">
        <div className="mb-5">
          <h3 className="text-lg sm:text-xl font-semibold text-[#071527]">
            {step === LAST ? "07 — Review & Secure Payment" : STEPS[step].title}
          </h3>
          <p className="text-[13px] text-slate-600 mt-1">
            {STEPS[step].intro}{" "}
            {step < LAST && (
              <>
                Fields marked <span className="text-red-500">*</span> are required.
              </>
            )}
          </p>
        </div>

        {body}

        {/* Navigation */}
        <div className="flex items-center justify-between gap-3 pt-5 mt-6 border-t border-slate-200">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              disabled={paying}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          ) : (
            <span />
          )}
          {step < LAST ? (
            <button
              type="button"
              onClick={() => goTo(step + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#071527] hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition"
            >
              {nextLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePay}
              disabled={paying}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-orange hover:bg-orange-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition"
            >
              {paying ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Processing…
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" /> Proceed to Secure Payment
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
// Support area picker (three choices; the eight areas open under the second one)
// ============================================================================

const SPECIFIC_AREA = "Support a Specific Area";

function SupportAreaPicker({
  value,
  onChange,
  hasError,
  renderDetails,
}: {
  /** General, non-recurring, one of the eight areas, or "" while an area is still to be picked. */
  value: string;
  onChange: (area: string) => void;
  hasError?: boolean;
  renderDetails: (area: string) => React.ReactNode;
}) {
  const specific = value !== GENERAL_SUPPORT && value !== NON_RECURRING_SUPPORT;
  const row = (label: string, active: boolean, onClick: () => void, opts: { badge?: boolean; opens?: boolean; small?: boolean } = {}) => (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-expanded={opts.opens ? active : undefined}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 text-start transition ${opts.small ? "py-2.5" : "py-3"} ${
        active ? "" : "hover:bg-slate-50"
      }`}
    >
      <span
        className={`rounded-full border-2 flex items-center justify-center shrink-0 ${
          opts.small ? "w-4 h-4" : "w-[18px] h-[18px]"
        } ${active ? "border-brand-orange bg-brand-orange" : "border-slate-300 bg-white"}`}
      >
        {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
      </span>
      <span
        className={`flex-1 min-w-0 text-sm leading-snug ${
          active ? "font-semibold text-[#071527]" : "text-slate-700"
        }`}
      >
        {label}
        {opts.badge && (
          <span className="ms-2 align-middle inline-flex px-1.5 py-px rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] font-semibold">
            Default
          </span>
        )}
      </span>
      {opts.opens && (
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform ${
            active ? "rotate-180 text-brand-orange" : "text-slate-400"
          }`}
        />
      )}
    </button>
  );

  return (
    <div
      role="radiogroup"
      className={`rounded-xl border divide-y overflow-hidden ${
        hasError ? "border-red-300 divide-red-100" : "border-slate-200 divide-slate-200"
      }`}
    >
      <div className={value === GENERAL_SUPPORT ? "bg-orange-50/40" : "bg-white"}>
        {row(GENERAL_SUPPORT, value === GENERAL_SUPPORT, () => onChange(GENERAL_SUPPORT), { badge: true })}
      </div>
      <div className={specific ? "bg-orange-50/40" : "bg-white"}>
        {row(SPECIFIC_AREA, specific, () => !specific && onChange(""), { opens: true })}
        {specific && (
          <div className="px-3 pb-3 sm:ps-11 sm:pe-4">
            <div
              role="radiogroup"
              aria-label="Support area"
              className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden"
            >
              {SECTOR_AREAS.map((area) => {
                const active = value === area;
                const details = active ? renderDetails(area) : null;
                return (
                  <div key={area}>
                    {row(area, active, () => onChange(area), { opens: programmesForArea(area).length > 0, small: true })}
                    {details && <div className="px-4 pb-4 sm:ps-11">{details}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className={value === NON_RECURRING_SUPPORT ? "bg-orange-50/40" : "bg-white"}>
        {row(NON_RECURRING_SUPPORT, value === NON_RECURRING_SUPPORT, () => onChange(NON_RECURRING_SUPPORT))}
      </div>
    </div>
  );
}

// ============================================================================
// Patient picker (targeted healthcare support)
// ============================================================================

function PatientPicker({
  patients,
  loading,
  value,
  onChange,
  hasError,
}: {
  patients: Patient[];
  loading: boolean;
  value: string;
  onChange: (p: Patient | null) => void;
  hasError?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = patients.find((p) => p.slug === value);
  const q = query.trim().toLowerCase();
  const matches = q
    ? patients.filter((p) =>
        [p.name, p.disease, p.hospital].some((t) => (t || "").toLowerCase().includes(q)),
      )
    : patients;
  const MAX_SHOWN = 6;
  const shown = matches.slice(0, MAX_SHOWN);
  const detail = (p: Patient) => [p.disease, p.hospital].filter(Boolean).join(" · ");
  const pick = (p: Patient) => {
    onChange(p);
    setQuery("");
    setOpen(false);
  };

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[#071527] truncate">{selected.name}</span>
            {selected.urgent && (
              <span className="px-1.5 py-px rounded bg-red-50 border border-red-200 text-red-700 text-[12px] font-semibold shrink-0">
                Urgent
              </span>
            )}
          </span>
          {detail(selected) && (
            <span className="block text-xs text-slate-600 truncate">{detail(selected)}</span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setOpen(true);
          }}
          className="text-xs font-semibold text-brand-orange hover:text-orange-700 underline underline-offset-2 shrink-0"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls="patient-options"
        aria-autocomplete="list"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "Enter") {
            e.preventDefault();
            if (shown[0]) pick(shown[0]);
          }
        }}
        placeholder={
          loading ? "Loading patient appeals…" : "Search by patient name, condition or hospital"
        }
        className={`${inputClass(hasError)} ps-9`}
      />
      {open && (
        <ul
          id="patient-options"
          role="listbox"
          className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg divide-y divide-slate-100"
        >
          {loading ? (
            <li className="px-3 py-2 text-xs text-slate-500">Loading patient appeals…</li>
          ) : !patients.length ? (
            <li className="px-3 py-2 text-xs text-slate-500">
              There are no open patient appeals right now.
            </li>
          ) : !shown.length ? (
            <li className="px-3 py-2 text-xs text-slate-500">No patient matches “{query}”.</li>
          ) : (
            shown.map((p) => (
              <li key={p.slug} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(p)}
                  className="w-full text-start px-3 py-2 hover:bg-slate-50 transition"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#071527] truncate">{p.name}</span>
                    {p.urgent && (
                      <span className="px-1.5 py-px rounded bg-red-50 border border-red-200 text-red-700 text-[12px] font-semibold shrink-0">
                        Urgent
                      </span>
                    )}
                  </span>
                  {detail(p) && (
                    <span className="block text-xs text-slate-600 truncate">{detail(p)}</span>
                  )}
                </button>
              </li>
            ))
          )}
          {!loading && matches.length > MAX_SHOWN && (
            <li className="px-3 py-1.5 text-[13px] text-slate-500">
              Showing {MAX_SHOWN} of {matches.length}. Type to narrow the list.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
