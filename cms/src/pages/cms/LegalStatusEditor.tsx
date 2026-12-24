import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, FileText, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { uploadPublicFile } from "../../services/uploadPublicFile";
import FilePickButtons from "../../components/common/FilePickButtons";
import ReorderButtons, { moveItem } from "../../components/common/ReorderButtons";

/**
 * Website Pages › Legal Status & Compliance.
 * - "org_profile": the numbers, dates and certificate files. Shared with receipts and verification.
 * - "legal_page": what only this page needs: section heading, card titles, notes, badges, order, extra cards.
 * Built-in cards must match client/src/Pages/AboutPage/LegalStatusPage.tsx.
 */
interface Card {
  id: string;
  title: string;
  note: string;
  verified: boolean;
  hidden: boolean;
  /** Number/text for cards that are not part of the organisation profile (GST, FCRA, added cards). */
  code?: string;
}

const BUILT_IN: Array<Card & { field?: string; fromField?: string; check?: string }> = [
  { id: "pan", title: "PAN", note: "", verified: true, hidden: false, field: "pan" },
  { id: "reg12AB", title: "12A/12AB", note: "", verified: true, hidden: false, field: "reg12AB", fromField: "reg12ABFrom" },
  { id: "approval80G", title: "80G Approval", note: "", verified: true, hidden: false, field: "approval80G", fromField: "approval80GFrom" },
  { id: "darpan", title: "NGO DARPAN", note: "", verified: true, hidden: false, field: "darpan" },
  { id: "csr1", title: "CSR1-Registration", note: "", verified: true, hidden: false, field: "csr1", check: "CSR00012345" },
  { id: "tan", title: "TAN", note: "", verified: true, hidden: false, field: "tan", check: "BPL12345E" },
  { id: "gst", title: "GST", note: "As per current charitable operations", verified: false, hidden: false, code: "Not Applicable" },
  { id: "fcra", title: "FCRA Status", note: "ISLAH does not accept foreign contributions at this time.", verified: false, hidden: false, code: "Not Applicable" },
];
const builtIn = (id: string) => BUILT_IN.find((b) => b.id === id);

const IDENTITY: Array<{ key: string; label: string; type?: string; wide?: boolean }> = [
  { key: "name", label: "Registered name" },
  { key: "constitution", label: "Legal constitution" },
  { key: "regNo", label: "Registration no." },
  { key: "regDate", label: "Date of registration", type: "date" },
  { key: "regAuthority", label: "Registration authority" },
  { key: "registeredAddress", label: "Registered office", wide: true },
];

const DEFAULT_HEADING = "Statutory & Regulatory Registrations";
const DEFAULT_SUBHEADING = "Official certificates, tax exemptions, and government recognitions:";

/** Saved cards in their saved order, then any built-in card that was never saved. */
function mergeCards(saved: Partial<Card>[] | undefined): Card[] {
  const list = (Array.isArray(saved) ? saved : [])
    .filter((c) => c?.id)
    .map((c) => {
      const { field: _f, fromField: _d, check: _c, ...base } = builtIn(c.id!) || {
        id: c.id!, title: "", note: "", verified: false, hidden: false, code: "",
      };
      return { ...base, ...c } as Card;
    });
  const missing = BUILT_IN.filter((b) => !list.some((c) => c.id === b.id)).map(
    ({ field: _f, fromField: _d, check: _c, ...base }) => ({ ...base })
  );
  return [...list, ...missing];
}

const input =
  "mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50";
const caption = "text-[11px] font-semibold text-slate-600";

export default function LegalStatusEditor({
  profile,
  saved,
  canEdit,
  canUpload,
  onSaved,
}: {
  profile: Record<string, any> | undefined;
  saved: { heading?: string; subheading?: string; cards?: Partial<Card>[] } | undefined;
  canEdit: boolean;
  canUpload: boolean;
  onSaved: () => void;
}) {
  const [org, setOrg] = useState<Record<string, any>>({});
  /** Only the profile fields changed here are written back, so other editors' changes are kept. */
  const [changed, setChanged] = useState<Record<string, any>>({});
  const [certChanges, setCertChanges] = useState<Record<string, string>>({});
  const [heading, setHeading] = useState("");
  const [subheading, setSubheading] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOrg(profile || {});
    setChanged({});
    setCertChanges({});
    setHeading(saved?.heading || DEFAULT_HEADING);
    setSubheading(saved?.subheading ?? DEFAULT_SUBHEADING);
    setCards(mergeCards(saved?.cards));
  }, [profile, saved]);

  const setField = (key: string, value: string) => {
    setOrg((o) => ({ ...o, [key]: value }));
    setChanged((c) => ({ ...c, [key]: value }));
  };
  const patch = (i: number, p: Partial<Card>) => setCards((l) => l.map((c, idx) => (idx === i ? { ...c, ...p } : c)));
  const certOf = (id: string): string => certChanges[id] ?? org.certificates?.[id] ?? "";

  const save = async () => {
    const unnamed = cards.find((c) => !c.title.trim());
    if (unnamed) {
      toast.error("Give every card a title, or remove the empty one.");
      return;
    }
    setSaving(true);
    try {
      if (Object.keys(changed).length || Object.keys(certChanges).length) {
        const fresh = await api.getSettings({ force: true });
        if (!fresh?.success) throw new Error("Could not load the current details. Nothing was saved.");
        const current = fresh.data?.org_profile || {};
        const res = await api.updateSetting("org_profile", {
          ...current,
          ...Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, String(v).trim()])),
          certificates: { ...(current.certificates || {}), ...certChanges },
        });
        if (!res?.success) throw new Error(res?.message || "Could not save the numbers");
      }
      const res = await api.updateSetting("legal_page", {
        heading: heading.trim(),
        subheading: subheading.trim(),
        cards: cards.map((c) => ({ ...c, title: c.title.trim(), note: c.note.trim(), ...(c.code !== undefined ? { code: c.code.trim() } : {}) })),
      });
      if (!res?.success) throw new Error(res?.message || "Could not save the cards");
      toast.success("Legal Status page saved. The website shows it within a few minutes.");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const saveButton = canEdit && (
    <button
      type="button"
      onClick={save}
      disabled={saving}
      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold transition shrink-0"
    >
      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save page
    </button>
  );

  return (
    <div className="space-y-5">
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Our legal identity</h2>
            <p className="text-[11px] text-slate-500">Also printed on receipts. An empty field is hidden on the page.</p>
          </div>
          {saveButton}
        </div>
        <fieldset disabled={!canEdit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {IDENTITY.map((f) => (
            <label key={f.key} className={`block ${f.wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
              <span className={caption}>{f.label}</span>
              <input type={f.type || "text"} className={input} value={org[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)} />
            </label>
          ))}
        </fieldset>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Registration cards</h2>
          <p className="text-[11px] text-slate-500">
            A card with no number is hidden. &ldquo;View Document&rdquo; appears once a certificate is uploaded, and anyone can open
            that file.
          </p>
        </div>
        <fieldset disabled={!canEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className={caption}>Section heading</span>
            <input className={input} value={heading} onChange={(e) => setHeading(e.target.value)} />
          </label>
          <label className="block">
            <span className={caption}>Line under the heading</span>
            <input className={input} value={subheading} onChange={(e) => setSubheading(e.target.value)} />
          </label>
        </fieldset>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {cards.map((c, i) => {
            const def = builtIn(c.id);
            const code = def?.field ? org[def.field] ?? "" : c.code ?? "";
            const cert = certOf(c.id);
            return (
              <fieldset
                key={c.id}
                disabled={!canEdit}
                className={`min-w-0 rounded-xl border border-slate-200 p-3 space-y-2.5 ${c.hidden ? "bg-slate-100/70" : "bg-slate-50/50"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800 truncate">
                    {c.title || "New card"} {c.hidden && <span className="font-semibold text-slate-400">· hidden</span>}
                  </p>
                  <div className="flex items-center gap-1 shrink-0">
                    <ReorderButtons index={i} count={cards.length} onMove={(d) => setCards((l) => moveItem(l, i, d))} />
                    {!def && (
                      <button
                        type="button"
                        title="Remove card"
                        onClick={() => setCards((l) => l.filter((_, idx) => idx !== i))}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className={caption}>Title</span>
                    <input className={input} value={c.title} onChange={(e) => patch(i, { title: e.target.value })} />
                  </label>
                  <label className="block">
                    <span className={caption}>Number or status</span>
                    <input
                      className={input}
                      value={code}
                      onChange={(e) => (def?.field ? setField(def.field, e.target.value) : patch(i, { code: e.target.value }))}
                    />
                  </label>
                  {def?.fromField && (
                    <label className="block">
                      <span className={caption}>Effective from</span>
                      <input type="date" className={input} value={org[def.fromField] ?? ""} onChange={(e) => setField(def.fromField!, e.target.value)} />
                    </label>
                  )}
                  <label className={`block ${def?.fromField ? "" : "sm:col-span-2"}`}>
                    <span className={caption}>Note (optional)</span>
                    <input
                      className={input}
                      value={c.note}
                      placeholder={def?.fromField ? "Empty: shows the date" : ""}
                      onChange={(e) => patch(i, { note: e.target.value })}
                    />
                  </label>
                </div>
                {def?.check && code === def.check && (
                  <p className="flex items-start gap-1 text-[11px] text-amber-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> This looks like a sample number. Enter the real one, or clear it to
                    hide the card.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={c.verified} onChange={(e) => patch(i, { verified: e.target.checked })} /> Show
                    &ldquo;Verified&rdquo; badge
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={!c.hidden} onChange={(e) => patch(i, { hidden: !e.target.checked })} /> Show on website
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {cert ? (
                    <>
                      <a href={cert} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                        <FileText className="w-3 h-3" /> Open certificate
                      </a>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setCertChanges((m) => ({ ...m, [c.id]: "" }))}
                          className="text-[11px] text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          Take off website
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">No certificate</span>
                  )}
                  {canEdit && canUpload && (
                    <FilePickButtons
                      replace={!!cert}
                      onFile={async (file) => {
                        try {
                          const url = await uploadPublicFile(file, `certificate-${c.id}`, `${c.title || "Registration"} certificate`);
                          setCertChanges((m) => ({ ...m, [c.id]: url }));
                          toast.success("Certificate uploaded. Press Save page to show it.");
                        } catch (e: any) {
                          toast.error(e?.message || "Upload failed");
                        }
                      }}
                    />
                  )}
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                setCards((l) => [...l, { id: `card-${Date.now().toString(36)}`, title: "", code: "", note: "", verified: false, hidden: false }])
              }
              className="text-xs font-bold text-[#f97316] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add card
            </button>
          )}
          {saveButton}
        </div>
      </section>
      <p className="text-[11px] text-slate-500">
        Bank details and downloadable PDFs are under{" "}
        <Link to="/cms/organisation" className="font-bold text-[#f97316]">Organisation &amp; Documents</Link>.
      </p>
    </div>
  );
}
