import { useEffect, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import FilePickButtons from "../common/FilePickButtons";
import { API_BASE_URL, financeApi, FinanceScope, FinanceTaxonomy } from "../../services/financeApi";

const field = "px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-800 font-medium focus:outline-none focus:border-[#f97316]";

export const inr = (rupees: number | undefined | null) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(rupees || 0);

/** Financial years up to the current one, newest first: "2026-27", "2025-26"… */
export function financialYears(count = 4): string[] {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return Array.from({ length: count }, (_, i) => `${start - i}-${String(start - i + 1).slice(-2)}`);
}

export function useFinanceTaxonomy(): FinanceTaxonomy | null {
  const [taxonomy, setTaxonomy] = useState<FinanceTaxonomy | null>(null);
  useEffect(() => {
    financeApi.getTaxonomy().then(setTaxonomy).catch(() => setTaxonomy(null));
  }, []);
  return taxonomy;
}

/** Initiatives of one work area (all of them for the general fund). */
export function InitiativeSelect({
  taxonomy,
  workArea,
  value,
  onChange,
  empty = "Not tied to an initiative",
  className,
}: {
  taxonomy: FinanceTaxonomy | null;
  workArea?: string;
  value: string;
  onChange: (id: string) => void;
  empty?: string;
  className?: string;
}) {
  const options = (taxonomy?.initiatives || []).filter((i) => !workArea || workArea === "GEN" || i.workArea === workArea);
  return (
    <select aria-label="Initiative" value={value} onChange={(e) => onChange(e.target.value)} className={className || field}>
      <option value="">{empty}</option>
      {options.map((i) => (
        <option key={i.id} value={i.id}>
          {i.name}
        </option>
      ))}
    </select>
  );
}

/** The patient a donation or bill belongs to, among the open cases. */
export function PatientSelect({
  taxonomy,
  value,
  onChange,
  className,
}: {
  taxonomy: FinanceTaxonomy | null;
  value: string;
  onChange: (slug: string) => void;
  className?: string;
}) {
  const options = taxonomy?.patients || [];
  return (
    <select aria-label="Patient" value={value} onChange={(e) => onChange(e.target.value)} className={className || field}>
      <option value="">Not for one patient</option>
      {value && !options.some((p) => p.slug === value) && <option value={value}>{value}</option>}
      {options.map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

/** Work area, initiative and office: the same three choices on the dashboard and in the reports. */
export function ScopeFilters({ value, onChange }: { value: FinanceScope; onChange: (scope: FinanceScope) => void }) {
  const taxonomy = useFinanceTaxonomy();
  const chosen = Boolean(value.workAreaId || value.initiativeId || value.office);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Work area"
        value={value.workAreaId || ""}
        onChange={(e) => onChange({ ...value, workAreaId: e.target.value, initiativeId: "" })}
        className={field}
      >
        <option value="">All work areas</option>
        <option value="GEN">General fund</option>
        {(taxonomy?.workAreas || []).map((w) => (
          <option key={w.code} value={w.code}>
            {w.name}
          </option>
        ))}
      </select>
      <InitiativeSelect
        taxonomy={taxonomy}
        workArea={value.workAreaId}
        value={value.initiativeId || ""}
        onChange={(initiativeId) => onChange({ ...value, initiativeId })}
        empty="All initiatives"
        className={`${field} max-w-[220px]`}
      />
      <select aria-label="Office" value={value.office || ""} onChange={(e) => onChange({ ...value, office: e.target.value })} className={field}>
        <option value="">All offices</option>
        {(taxonomy?.offices || []).map((o) => (
          <option key={o.code} value={o.code}>
            {o.name}
          </option>
        ))}
      </select>
      {chosen && (
        <button type="button" onClick={() => onChange({})} className="text-xs font-bold text-[#c2410c] hover:underline cursor-pointer">
          Clear
        </button>
      )}
    </div>
  );
}

/** Uploaded bills and patient papers are private: the backend opens them only for staff who may see them. */
export function evidenceHref(url: string): string {
  const key = url.match(/^\/api\/upload\/private\/(.+)$/)?.[1];
  if (!key) return url;
  return `${API_BASE_URL}/upload/private?key=${encodeURIComponent(key)}&token=${localStorage.getItem("islah_admin_token") || ""}`;
}

const fileName = (url: string) => decodeURIComponent(url.split("/").pop() || "File").replace(/^\d{10,}[-_]/, "");

export function EvidenceLinks({ urls }: { urls?: string[] }) {
  if (!urls?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
      {urls.map((u, i) => (
        <a key={u} href={evidenceHref(u)} target="_blank" rel="noopener noreferrer" title={fileName(u)} className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline">
          <Paperclip className="w-3 h-3" /> File {i + 1}
        </a>
      ))}
    </span>
  );
}

export function EvidenceField({ label, urls, onChange }: { label: string; urls: string[]; onChange: (urls: string[]) => void }) {
  const upload = async (file: File) => {
    try {
      onChange([...urls, await financeApi.uploadEvidence(file)]);
    } catch (err: any) {
      toast.error(err.message || "The file could not be uploaded");
    }
  };
  return (
    <div>
      <p className="text-[11px] font-bold text-slate-700 mb-1">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {urls.map((u) => (
          <span key={u} className="inline-flex items-center gap-1 max-w-[220px] px-2 py-1 rounded-lg bg-slate-100 text-[11px] text-slate-700">
            <a href={evidenceHref(u)} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
              {fileName(u)}
            </a>
            <button type="button" aria-label="Remove file" onClick={() => onChange(urls.filter((x) => x !== u))} className="text-slate-400 hover:text-rose-600 cursor-pointer">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <FilePickButtons onFile={upload} disabled={urls.length >= 10} />
      </div>
    </div>
  );
}
