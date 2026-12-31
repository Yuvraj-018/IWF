import { useState, type ReactNode } from "react";
import { ChevronDown, FileText } from "lucide-react";
import { API_BASE_URL } from "../../services/httpClient";

/** Questions whose saved name does not read well by itself. Any other one is shown under its own name. */
const LABELS: Record<string, string> = {
  ageGroup: "Age group",
  hearAbout: "Heard about ISLAH from",
  referral: "Referred by",
  referralName: "Referred by",
  optUpdates: "Wants updates",
  communicationConsent: "Wants updates",
  communityConsent: "Agreed to the community page",
  whyJoin: "Why they want to join",
  strengths: "Strengths they bring",
  collaborated: "Worked with ISLAH before",
  collabDetails: "Details of earlier work",
  logoConsent: "Logo may be shown",
  logoPermission: "Logo may be shown",
  orgName: "Organisation",
  orgType: "Organisation type",
  orgCommonName: "Common name",
  orgEstYear: "Established in",
  orgYear: "Established in",
  orgWebsite: "Website",
  orgOfficialPhone: "Official phone",
  orgRegType: "Registration type",
  orgRegNumber: "Registration number",
  orgRegAuthority: "Registered with",
  orgPan: "Organisation PAN",
  orgCountry: "Country",
  orgIntro: "About the organisation",
  pin: "PIN code",
  pincode: "PIN code",
  whatsapp: "WhatsApp",
  idProof: "Identity proof",
  orgRegCert: "Registration certificate",
  orgAuthLetter: "Authorisation letter",
  orgLogo: "Organisation logo",
  panFileUrl: "PAN card",
  donorPhotoUrl: "Donor photo",
  orgLogoUrl: "Organisation logo",
  profilePhotoUrl: "Profile photo",
  contributionType: "Type of contribution",
  supportAreas: "Areas supported",
  programmeChoice: "Use of the gift",
  patientName: "Patient",
  donorCategory: "Donor category",
  documentation: "Receipt asked for",
  displayOrgName: "Name to show on the website",
  displayName: "Name to show on the website",
  displayDescription: "Description to show on the website",
  displayWebsite: "Website to show",
  days: "Available days",
  expertise: "Subject or field",
  contributionDetail: "How they want to work with ISLAH",
  proposedLocation: "Where they want to work",
  objective: "What the sponsorship should do",
  targetArea: "Where it should help",
  purposeDetails: "Message from the donor",
  prevExperience: "Earlier experience",
  prevOrg: "Earlier organisation",
  otherSector: "Other work area",
  reviewNotes: "Review notes",
  recognition: "Name on the website",
};
/** Technical details, agreement ticks, and answers the screens show in their own place. */
const HIDDEN = new Set([
  "source", "formMode", "documents", "cvFileUrl", "cvFileName", "resume", "photoUrl", "accountContact", "displayBeforeHidden",
  "preferredLanguage", "typed", "turnstileToken", "declaration", "declarations", "publicId", "url", "countryCode", "whatsappCode", "termsAccepted",
]);
const CHOICES: Record<string, string> = {
  public: "Show name on website",
  anonymous: "Count without a name",
  private: "Keep off website",
};

export const answerLabel = (key: string) =>
  LABELS[key] ||
  key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** Private files open only for staff who may see them; the server checks. */
export function staffFileLink(url: string): string {
  const key = url.match(/^\/?api\/upload\/private\/(.+)$/)?.[1];
  if (!key) return url;
  return `${API_BASE_URL}/upload/private?key=${encodeURIComponent(key)}&token=${localStorage.getItem("islah_admin_token") || ""}`;
}

function text(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (Array.isArray(value)) return value.map((v) => text(key, v)).filter(Boolean).join(", ");
  if (typeof value === "object") {
    return Object.entries(value)
      .map(([k, v]) => [answerLabel(k), text(k, v)])
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ");
  }
  if (key === "recognition") return CHOICES[String(value)] || String(value);
  return String(value).trim();
}

/** Every answer as a [label, value] row, with groups such as the representative opened up. */
export function answerRows(answers: Record<string, any> | undefined, skip: string[] = []): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(answers || {})) {
    if (HIDDEN.has(key) || skip.includes(key) || /Url$/.test(key) || /^decl[A-Z]/.test(key)) continue;
    // The work-area picker is stored as sectors, their areas and free text.
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) {
        const shown = HIDDEN.has(k) ? "" : text(k, v);
        if (shown) rows.push([key === "sectors" ? answerLabel(k) : `${answerLabel(key)}: ${answerLabel(k).toLowerCase()}`, shown]);
      }
      continue;
    }
    const shown = text(key, value);
    if (shown) rows.push([answerLabel(key), shown]);
  }
  return rows;
}

export function AnswerList({ rows }: { rows: Array<[string, ReactNode]> }) {
  const filled = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined);
  if (!filled.length) return null;
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
      {filled.map(([label, value], i) => (
        <div key={`${label}-${i}`} className={`min-w-0 ${typeof value === "string" && value.length > 60 ? "sm:col-span-2" : ""}`}>
          <dt className="text-[11px] text-slate-500">{label}</dt>
          <dd className="font-semibold text-slate-800 whitespace-pre-line break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FileLinks({ files }: { files: Array<{ label: string; name?: string; url?: string }> }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Uploaded files">
      {files.map((f) => (
        <li key={f.label + (f.url || f.name)} className="max-w-full">
          {f.url ? (
            <a
              href={staffFileLink(f.url)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-2 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-xs border border-orange-200 transition"
            >
              <FileText className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span className="font-bold text-orange-700 shrink-0">{f.label}</span>
              {f.name && <span className="text-slate-600 truncate">{f.name}</span>}
            </a>
          ) : (
            <span className="inline-flex max-w-full items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 text-xs text-slate-500 border border-slate-200">
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="font-bold shrink-0">{f.label}</span>
              <span className="truncate">{f.name || "not available"}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** "All details" under a card: closed at first, so the list stays short. */
export function AllDetails({ rows }: { rows: Array<[string, ReactNode]> }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <div className="pt-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 text-xs font-bold text-[#c2410c] hover:underline cursor-pointer"
      >
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        {open ? "Hide details" : `All details (${rows.length})`}
      </button>
      {open && (
        <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <AnswerList rows={rows} />
        </div>
      )}
    </div>
  );
}
