import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { EnglishName } from "@/components/forms/EnglishName";
import { AlertCircle, ArrowRight, CheckCheck, RefreshCw } from "lucide-react";
import Turnstile from "@/components/common/Turnstile";
import { submitApplication } from "@/services/applicationService";
import { uploadSingleFile } from "@/services/uploadService";
import { blockNumbersOnKeyDown, sanitizeName } from "@/utils/formValidation";
import {
  CheckboxRow,
  CityField,
  Field,
  FileUpload,
  PhoneInput,
  SelectInput,
  focusFirstError,
  inputClass,
  type FieldErrors,
  type UploadedFile,
} from "@/components/forms/formFields";
import { EMAIL_RE, QUALIFICATIONS, isValidPhone, phoneError } from "@/components/forms/formRules";
import {
  AccountNote,
  LockedValue,
  knownPlace,
  useAccountFill,
  useFixedContact,
  useMyDetails,
} from "@/components/forms/myDetails";
import { AgreementText } from "@/components/forms/Agreement";
import type { MyDetails } from "@/services/memberService";
import { GENERAL_APPLICATION } from "@/content/careerOpenings";
import { INDIAN_STATES } from "@/content/locations";

const OUTSIDE_INDIA = "Outside India";

const EXPERIENCE = [
  "Fresher",
  "Less than 1 year",
  "1–2 years",
  "2–5 years",
  "5–10 years",
  "More than 10 years",
];

const EMPTY = {
  fullName: "",
  countryCode: "+91",
  phone: "",
  email: "",
  qualification: "",
  experience: "",
  state: "",
  city: "",
  position: "",
  declaration: false,
};

const POLICIES = [
  { text: "Employment Policy", to: "/employment-policy" },
  { text: "Code of Conduct", to: "/code-of-conduct" },
];

/** What the account fills in. The candidate can change it. */
function accountGroups(d: MyDetails | null): (Partial<typeof EMPTY> | null)[] {
  if (!d || d.organisation) return [];
  const place = knownPlace(d);
  return [
    place
      ? { state: place.country === "India" ? place.state : OUTSIDE_INDIA, city: place.city }
      : null,
  ];
}

export function CareerApplicationForm({
  positions,
  selectedPosition,
}: {
  positions: string[];
  /** Pre-selects a position when a candidate clicks "Apply Now" on a role. */
  selectedPosition?: string;
}) {
  const [typed, setV] = useState(EMPTY);
  // The name, mobile number and email of a signed-in person come from My Account.
  const { signedIn, details } = useMyDetails();
  const fixed = useFixedContact(details);
  const base = useAccountFill(EMPTY, accountGroups(details), setV);
  const v = useMemo(() => {
    const { name, ...contact } = fixed;
    return name ? { ...typed, ...contact, fullName: name } : typed;
  }, [typed, fixed]);
  const [resume, setResume] = useState<UploadedFile | null>(null);
  const [photo, setPhoto] = useState<UploadedFile | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [token, setToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    if (selectedPosition) {
      setV((p) => ({ ...p, position: selectedPosition }));
      setErrors(({ position: _p, ...rest }) => rest);
    }
  }, [selectedPosition]);

  const set = <K extends keyof typeof EMPTY>(k: K, val: (typeof EMPTY)[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors(({ [k]: _x, ...rest }) => rest);
  };

  const allPositions = [...positions, GENERAL_APPLICATION];

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!v.position) e.position = "Select the position you are applying for.";
    if (v.fullName.trim().length < 3) e.fullName = "Please enter your full name.";
    if (!isValidPhone(v.countryCode, v.phone))
      e.phone = phoneError(v.countryCode, v.phone) ?? "Enter a valid mobile number.";
    if (!EMAIL_RE.test(v.email.trim())) e.email = "Enter a valid email address.";
    if (!v.qualification) e.qualification = "Select your qualification.";
    if (!v.experience) e.experience = "Select your experience.";
    if (!v.state) e.state = "Select the state you live in.";
    if (v.city.trim().length < 2) e.city = "Enter the city or district you live in.";
    if (!resume) e.resume = "Please upload your resume (PDF, DOC or DOCX).";
    if (!v.declaration) e.declaration = "Required";
    return e;
  };

  const submit = async () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please complete the highlighted fields.");
      setTimeout(() => focusFirstError(e), 50);
      return;
    }
    if (!token) {
      toast.error("Please wait for the security check to finish, then submit.");
      return;
    }
    setSubmitting(true);
    setApiError(null);
    try {
      const file = await uploadSingleFile(resume!.file, "islah/applications/career");
      const photoFile = photo
        ? await uploadSingleFile(photo.file, "islah/applications/career/photos")
        : null;
      const res = await submitApplication({
        type: "career",
        fullName: v.fullName.trim(),
        email: v.email.trim(),
        phone: v.phone,
        countryCode: v.countryCode,
        city: v.city.trim(),
        state: v.state,
        message: v.position,
        resumeUrl: file.url,
        turnstileToken: token,
        formData: {
          position: v.position,
          qualification: v.qualification,
          experience: v.experience,
          currentLocation: `${v.city.trim()}, ${v.state}`,
          cvFileUrl: file.url,
          cvFileName: resume!.name,
          resume: { name: resume!.name, url: file.url },
          ...(photoFile
            ? {
                photoUrl: photoFile.url,
                documents: { photo: { name: photo!.name, url: photoFile.url } },
              }
            : {}),
        },
      });
      setReference(
        res?.applicationId ||
          res?.id ||
          `ISLAH-CAR-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`,
      );
      toast.success("Application submitted successfully!");
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : "Could not submit your application.";
      setApiError(`${msg} Please try again.`);
      // The security token was spent by this attempt; get a fresh one for the retry.
      setToken("");
      setTurnstileReset((n) => n + 1);
      toast.error("Submission failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (reference) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center">
        <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3">
          <CheckCheck className="w-6 h-6" />
        </div>
        <h3 className="text-xl font-semibold text-[#071527]">Application Received</h3>
        <p className="text-sm text-slate-600 mt-2 max-w-lg mx-auto">
          Thank you for applying for <strong>{v.position}</strong>. Our team will review your
          profile and contact shortlisted candidates for the next stage.
        </p>
        <p className="mt-3 text-sm">
          Reference: <span className="font-mono font-semibold text-[#071527]">{reference}</span>
        </p>
        <button
          type="button"
          onClick={() => {
            setReference(null);
            setV(base);
            setResume(null);
            setPhoto(null);
          }}
          className="mt-4 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          Apply for another role
        </button>
      </div>
    );
  }

  const has = (k: string) => Boolean(errors[k]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs">
      <AccountNote signedIn={signedIn} filled={Boolean(fixed.name)} className="mb-4" />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3.5">
        <Field name="position" label="Position Applied For" required error={errors.position}>
          <SelectInput
            value={allPositions.includes(v.position) ? v.position : ""}
            onChange={(x) => set("position", x)}
            options={allPositions}
            placeholder="Select position"
            hasError={has("position")}
          />
        </Field>
        <Field name="fullName" label="Full Name" required error={errors.fullName}>
          {fixed.name ? (
            <LockedValue value={fixed.name} label="Full Name" />
          ) : (
            <>
              <input
                type="text"
                value={v.fullName}
                maxLength={60}
                onKeyDown={blockNumbersOnKeyDown}
                onChange={(e) => set("fullName", sanitizeName(e.target.value))}
                placeholder="Enter your full name"
                className={inputClass(has("fullName"))}
              />
              <EnglishName value={v.fullName} />
            </>
          )}
        </Field>
        <Field name="phone" label="Mobile Number" required error={errors.phone}>
          {fixed.phone ? (
            <LockedValue value={`${v.countryCode} ${v.phone}`} label="Mobile Number" />
          ) : (
            <>
              <PhoneInput
                countryCode={v.countryCode}
                onCountryCodeChange={(c) => set("countryCode", c)}
                value={v.phone}
                onChange={(p) => set("phone", p)}
                hasError={has("phone")}
              />
            </>
          )}
        </Field>
        <Field name="email" label="Email Address" required error={errors.email}>
          {fixed.email ? (
            <LockedValue value={fixed.email} label="Email Address" />
          ) : (
            <>
              <input
                type="email"
                value={v.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="Enter email address"
                className={inputClass(has("email"))}
              />
            </>
          )}
        </Field>
        <Field name="qualification" label="Qualification" required error={errors.qualification}>
          <SelectInput
            value={v.qualification}
            onChange={(x) => set("qualification", x)}
            options={QUALIFICATIONS}
            placeholder="Select qualification"
            hasError={has("qualification")}
          />
        </Field>
        <Field name="experience" label="Experience" required error={errors.experience}>
          <SelectInput
            value={v.experience}
            onChange={(x) => set("experience", x)}
            options={EXPERIENCE}
            placeholder="Select experience"
            hasError={has("experience")}
          />
        </Field>
        <Field name="state" label="Current State" required error={errors.state}>
          <SelectInput
            value={v.state}
            onChange={(x) => {
              if (x !== v.state) set("city", "");
              set("state", x);
            }}
            options={[...INDIAN_STATES, OUTSIDE_INDIA]}
            placeholder="Select state / UT"
            hasError={has("state")}
          />
        </Field>
        <Field name="city" label="Current City / District" required error={errors.city}>
          <CityField
            state={v.state}
            isIndia={v.state !== OUTSIDE_INDIA}
            value={v.city}
            onChange={(x) => set("city", x.slice(0, 80))}
            hasError={has("city")}
          />
        </Field>
        <Field
          name="resume"
          label="Upload Resume"
          required
          error={errors.resume}
          hint="PDF, DOC or DOCX — max 4 MB."
        >
          <FileUpload
            value={resume}
            onChange={(f) => {
              setResume(f);
              setErrors(({ resume: _r, ...rest }) => rest);
            }}
            accept="application/pdf,.doc,.docx"
            hasError={has("resume")}
          />
        </Field>
        <Field name="photo" label="Your Photo" optional hint="JPG, PNG or WEBP — max 4 MB.">
          <FileUpload
            value={photo}
            onChange={setPhoto}
            accept="image/jpeg,image/png,image/webp"
            imageOnly
          />
        </Field>
      </div>

      <div id="field-declaration" className="scroll-mt-28 mt-4">
        <CheckboxRow
          checked={v.declaration}
          onChange={(c) => set("declaration", c)}
          required
          hasError={has("declaration")}
        >
          <AgreementText policies={POLICIES} />
        </CheckboxRow>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Turnstile
          action="application"
          resetSignal={turnstileReset}
          onSuccess={setToken}
          onExpire={() => setToken("")}
          onError={() => setToken("")}
        />
        <button
          type="button"
          onClick={submit}
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-brand-orange hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold transition"
        >
          {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
          {submitting ? "Submitting…" : "Submit Application"}
          {!submitting && <ArrowRight className="w-4 h-4" />}
        </button>
      </div>
      {apiError && (
        <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-px" />
          <span>{apiError}</span>
        </div>
      )}
    </div>
  );
}
