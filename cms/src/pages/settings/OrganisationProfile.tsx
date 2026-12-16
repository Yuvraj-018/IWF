import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, FileText, Loader2, Save, Upload } from "lucide-react";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { CERTIFICATES, SITE_DOCUMENTS } from "../../config/siteDocuments";

/**
 * Site-wide › Organisation & Documents.
 * - "org_profile": legal name, registration numbers, addresses, certificate files. Used by the website
 *   (Legal Status, receipts, certificates, footer/header) and the backend (emailed receipts, verification).
 * - "site_documents": the downloadable PDFs linked across the website.
 */
type Profile = Record<string, any> & { certificates?: Record<string, string> };

const FIELDS: Array<{ key: string; label: string; wide?: boolean; type?: string; check?: string }> = [
  { key: "name", label: "Registered name" },
  { key: "tagline", label: "Tagline (on receipts)" },
  { key: "constitution", label: "Legal constitution (e.g. Registered Trust)" },
  { key: "regNo", label: "Registration no." },
  { key: "regDate", label: "Date of registration", type: "date" },
  { key: "regAuthority", label: "Registration authority" },
  { key: "registeredAddress", label: "Registered office address", wide: true },
  { key: "website", label: "Website" },
  { key: "pan", label: "PAN" },
  { key: "reg12AB", label: "12A / 12AB registration no." },
  { key: "reg12ABFrom", label: "12A / 12AB effective from", type: "date" },
  { key: "approval80G", label: "80G approval no." },
  { key: "approval80GFrom", label: "80G effective from", type: "date" },
  { key: "darpan", label: "NGO Darpan ID", check: "An older record used BR/2016/0101449. Confirm which is correct." },
  { key: "csr1", label: "CSR-1 registration no.", check: "This looks like a placeholder. Another record used CSR00010141." },
  { key: "tan", label: "TAN", check: "This looks like a placeholder. Enter the real TAN or clear it to hide it." },
];

/** Shown on the Donate page and the "Support our work" brochure. */
const BANK_FIELDS: Array<{ key: string; label: string; wide?: boolean }> = [
  { key: "bankAccountName", label: "Account name" },
  { key: "bankAccountNo", label: "Account number" },
  { key: "bankAccountType", label: "Account type" },
  { key: "bankIfsc", label: "IFS code" },
  { key: "bankMicr", label: "MICR code" },
  { key: "bankName", label: "Bank name" },
  { key: "bankBranch", label: "Branch", wide: true },
  { key: "chequePayableTo", label: "Cheques payable to", wide: true },
];

const input =
  "w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-[#f97316] outline-hidden";

/** Uploads a PDF/image to the media library and returns its public URL. */
async function uploadFile(file: File, key: string, title: string): Promise<string> {
  const fd = new FormData();
  fd.append("key", key);
  fd.append("title", title);
  fd.append("category", "reports");
  fd.append("mediaType", file.type.startsWith("image/") ? "photo" : "document");
  fd.append("altText", title);
  fd.append("file", file);
  const res = await api.uploadMedia(fd);
  const url = res?.data?.url;
  if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
  return url;
}

function FileButton({ label, onFile, disabled }: { label: string; onFile: (f: File) => Promise<void>; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="application/pdf,image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try {
            await onFile(f);
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => ref.current?.click()}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />} {label}
      </button>
    </>
  );
}

export default function OrganisationProfile() {
  const { can } = useAuth();
  const canEdit = can("cms.settings:edit");
  const canUpload = can("cms.media:create");
  const [profile, setProfile] = useState<Profile>({});
  const [docs, setDocs] = useState<Record<string, { url: string; title?: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getSettings({ force: true })
      .then((res: any) => {
        setProfile(res?.data?.org_profile || {});
        setDocs(res?.data?.site_documents || {});
      })
      .finally(() => setLoading(false));
  }, []);

  const saveSetting = async (key: string, data: Record<string, any>, message: string) => {
    const res = await api.updateSetting(key, data);
    if (res?.success) toast.success(message);
    else throw new Error(res?.message || "Could not save");
  };

  const saveProfile = async (next = profile) => {
    setSaving(true);
    try {
      await saveSetting("org_profile", next, "Organisation details saved. Receipts and the website use them within a minute.");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const setCertificate = async (certKey: string, url: string) => {
    const next = { ...profile, certificates: { ...(profile.certificates || {}), [certKey]: url } };
    setProfile(next);
    await saveProfile(next);
  };

  const setDocument = async (key: string, title: string, url: string) => {
    const next = { ...docs, [key]: { url, title } };
    setDocs(next);
    try {
      await saveSetting("site_documents", next, `"${title}" updated on the website.`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 p-8">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading organisation details…
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="text-xl font-black text-[#071527]">Organisation &amp; Documents</h1>
        <p className="text-xs text-slate-500 mt-1">
          One place for the legal details and files the website shows. Donation receipts (website and email), certificates,
          the Legal Status page and document verification all read from here.
        </p>
      </div>

      {/* Legal details */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#071527]">Legal &amp; registration details</h2>
          {canEdit && (
            <button
              type="button"
              onClick={() => saveProfile()}
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save details
            </button>
          )}
        </div>
        <fieldset disabled={!canEdit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {FIELDS.map((f) => {
            const cert = CERTIFICATES.find((c) => c.field === f.key);
            const certUrl = cert ? profile.certificates?.[cert.key] : undefined;
            return (
              <label key={f.key} className={f.wide ? "md:col-span-3" : ""}>
                <span className="block text-[11px] font-semibold text-slate-600 mb-1">{f.label}</span>
                <input
                  type={f.type || "text"}
                  className={input}
                  value={profile[f.key] ?? ""}
                  onChange={(e) => setProfile((p) => ({ ...p, [f.key]: e.target.value }))}
                />
                {f.check && (
                  <span className="mt-1 flex items-start gap-1 text-[10px] text-amber-700">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-px" /> {f.check}
                  </span>
                )}
                {cert && (
                  <span className="mt-1.5 flex items-center gap-2">
                    {certUrl ? (
                      <a href={certUrl} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                        <FileText className="w-3 h-3" /> Certificate on file
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">No certificate uploaded</span>
                    )}
                    {canEdit && canUpload && (
                      <FileButton
                        label={certUrl ? "Replace" : "Upload"}
                        onFile={async (file) => {
                          try {
                            const url = await uploadFile(file, `certificate-${cert.key}`, `${cert.label} certificate`);
                            await setCertificate(cert.key, url);
                          } catch (e: any) {
                            toast.error(e.message);
                          }
                        }}
                      />
                    )}
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>
        <h3 className="text-xs font-bold text-[#071527] pt-2">Bank account for offline donations</h3>
        <fieldset disabled={!canEdit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {BANK_FIELDS.map((f) => (
            <label key={f.key} className={f.wide ? "md:col-span-3" : ""}>
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">{f.label}</span>
              <input
                className={input}
                value={profile[f.key] ?? ""}
                onChange={(e) => setProfile((p) => ({ ...p, [f.key]: e.target.value }))}
              />
            </label>
          ))}
        </fieldset>
        <p className="text-[11px] text-slate-500">
          Main phone and email are under Settings › Organisation. Office addresses (including the administrative office
          used on receipts and for cheques) are edited on{" "}
          <a href="/cms/pages/contact" className="font-bold text-[#f97316]">Website Pages › Contact</a>. A field left empty is
          hidden on the website.
        </p>
      </section>

      {/* Documents */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-[#071527]">Website documents (PDF)</h2>
        <p className="text-[11px] text-slate-500">Upload a new file to replace the download everywhere it appears.</p>
        <div className="divide-y divide-slate-100">
          {SITE_DOCUMENTS.map((d) => {
            const current = docs[d.key]?.url;
            return (
              <div key={d.key} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800">{d.title}</p>
                  <p className="text-[10px] text-slate-400">Shown on: {d.usedOn}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {current ? (
                    <a href={current} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" /> Open current
                    </a>
                  ) : (
                    <span className="text-[11px] text-amber-700">Not uploaded (link hidden)</span>
                  )}
                  {canEdit && canUpload && (
                    <FileButton
                      label={current ? "Replace" : "Upload"}
                      onFile={async (file) => {
                        try {
                          const url = await uploadFile(file, `document-${d.key}`, d.title);
                          await setDocument(d.key, d.title, url);
                        } catch (e: any) {
                          toast.error(e.message);
                        }
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
