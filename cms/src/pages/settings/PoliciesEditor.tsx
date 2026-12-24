import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ExternalLink, FileUp, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { getClientUrl } from "../../services/config";
import { useAuth } from "../../context/AuthContext";
import ReorderButtons, { moveItem } from "../../components/common/ReorderButtons";
import { POLICY_SLUGS, hasPolicyContent, originalPolicy, policyKey, type SavedPolicy } from "../../config/policies";
import { EXTENDED_POLICY_CONTENT, type ExtendedPolicySlug } from "../../config/policyDefaults";

/**
 * Site-wide › Policies: the text of every policy page, its effective date and official PDF.
 * Each policy is its own setting, "policy_<slug>" (category "policies"), so no single record grows
 * large and visitors load only the policy they open. A policy never saved here shows its original text.
 */
interface EditableSection {
  heading: string;
  /** Paragraphs separated by a blank line. */
  text: string;
}
const SLUGS = POLICY_SLUGS;
const keyOf = policyKey;
const hasContent = hasPolicyContent;
const fromOriginal = originalPolicy;
const input =
  "w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50";

const toEditable = (p: SavedPolicy): EditableSection[] =>
  p.sections.map((s) => ({ heading: s.heading, text: s.body.join("\n\n") }));
const fromEditable = (sections: EditableSection[]) =>
  sections
    .filter((s) => s.heading.trim() || s.text.trim())
    .map((s) => ({
      heading: s.heading.trim(),
      body: s.text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
    }));

export default function PoliciesEditor() {
  const { can } = useAuth();
  const canEdit = can("cms.settings:edit");
  const [saved, setSaved] = useState<Record<string, SavedPolicy>>({});
  // The policy is in the address (?policy=privacy-policy), so the Policies directory can link to each one.
  const [params, setParams] = useSearchParams();
  const wanted = params.get("policy") as ExtendedPolicySlug | null;
  const slug = wanted && SLUGS.includes(wanted) ? wanted : SLUGS[0];
  const setSlug = (s: ExtendedPolicySlug) => setParams({ policy: s }, { replace: true });
  const [meta, setMeta] = useState({ title: "", subtitle: "", effectiveDate: "", pdfUrl: "" });
  const [sections, setSections] = useState<EditableSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .getSettingsCategory("policies")
      .then((all) => {
        const bySlug: Record<string, SavedPolicy> = {};
        for (const slug of SLUGS) if (hasContent(all[keyOf(slug)])) bySlug[slug] = all[keyOf(slug)];
        setSaved(bySlug);
      })
      .catch((e) => toast.error(e?.message || "Could not load policies"))
      .finally(() => setLoading(false));
  }, []);

  const current = useMemo(() => saved[slug] || fromOriginal(slug), [saved, slug]);
  useEffect(() => {
    setMeta({ title: current.title, subtitle: current.subtitle, effectiveDate: current.effectiveDate, pdfUrl: current.pdfUrl || "" });
    setSections(toEditable(current));
  }, [current]);

  /** Saves one policy (an empty record = back to the original text). */
  const persist = async (target: ExtendedPolicySlug, policy: SavedPolicy | null, message: string) => {
    setSaving(true);
    try {
      const res = await api.updateSetting(keyOf(target), policy || {}, "policies");
      if (!res?.success) throw new Error(res?.message || "Could not save");
      setSaved((prev) => {
        const next = { ...prev };
        if (policy) next[target] = policy;
        else delete next[target];
        return next;
      });
      // The directory card shows the same title as the policy page.
      const fresh = await api.getSettings({ force: true });
      if (!fresh?.success) throw new Error("Policy saved, but its title in the policies list could not be updated. Save again.");
      const page = fresh.data?.policies_page || {};
      const title = policy?.title.trim() || originalPolicy(target).title;
      if ((page.items?.[target]?.title || originalPolicy(target).title) !== title) {
        const list = await api.updateSetting("policies_page", {
          ...page,
          items: { ...(page.items || {}), [target]: { ...(page.items?.[target] || {}), title } },
        });
        if (!list?.success) throw new Error("Policy saved, but its title in the policies list could not be updated. Save again.");
      }
      toast.success(message);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const save = () =>
    persist(slug, { ...meta, sections: fromEditable(sections) }, `"${meta.title}" saved. The website shows it within a few minutes.`);

  const resetToOriginal = () => {
    if (!confirm("Go back to the original text of this policy? Your saved changes to it will be removed.")) return;
    void persist(slug, null, "Policy reset to its original text.");
  };

  const uploadPdf = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Please choose a PDF under 10 MB.");
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadSingleFile(file);
      const url = res?.file?.url;
      if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
      setMeta((m) => ({ ...m, pdfUrl: url }));
      toast.success("PDF uploaded. Click Save policy to publish it.");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 p-8">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading policies…
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-12">
      <div>
        <Link to="/cms/pages/policies" className="text-[11px] font-bold text-slate-500 hover:text-[#f97316]">← All policies</Link>
        <h1 className="text-xl font-black text-[#071527]">Policies</h1>
        <p className="text-xs text-slate-500 mt-1">
          The text of each policy page, its effective date and the official PDF. The organisation's address, email and
          website in the text are filled in automatically from Organisation &amp; Documents.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <label className="text-xs font-bold text-slate-700">Policy</label>
        <select value={slug} onChange={(e) => setSlug(e.target.value as ExtendedPolicySlug)} className={`${input} max-w-sm`}>
          {SLUGS.map((s) => (
            <option key={s} value={s}>
              {(saved[s]?.title || EXTENDED_POLICY_CONTENT[s].title) + (saved[s] ? "  (edited)" : "")}
            </option>
          ))}
        </select>
        <a href={`${getClientUrl()}/${slug}`} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#f97316] flex items-center gap-1">
          <ExternalLink className="w-3.5 h-3.5" /> Open on website
        </a>
      </div>

      <fieldset disabled={!canEdit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="md:col-span-2">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Title</span>
            <input className={input} value={meta.title} onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value }))} />
          </label>
          <label>
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Effective date (as shown, e.g. 01/04/2026)</span>
            <input className={input} value={meta.effectiveDate} onChange={(e) => setMeta((m) => ({ ...m, effectiveDate: e.target.value }))} />
          </label>
          <label className="md:col-span-3">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">Short summary</span>
            <input className={input} value={meta.subtitle} onChange={(e) => setMeta((m) => ({ ...m, subtitle: e.target.value }))} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-slate-600">Official PDF:</span>
          {meta.pdfUrl ? (
            <a href={meta.pdfUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> Open current PDF
            </a>
          ) : (
            <span className="text-slate-500">None uploaded — the button opens the general document as before</span>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void uploadPdf(f);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileUp className="w-3 h-3" />}
            {meta.pdfUrl ? "Replace PDF" : "Upload PDF"}
          </button>
          {meta.pdfUrl && (
            <button type="button" onClick={() => setMeta((m) => ({ ...m, pdfUrl: "" }))} className="text-slate-400 hover:text-rose-600 cursor-pointer">
              Remove
            </button>
          )}
        </div>
      </fieldset>

      <fieldset disabled={!canEdit} className="space-y-3">
        {sections.map((s, i) => (
          <div key={i} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-[#f97316] w-6">{i + 1}.</span>
              <input
                className={`${input} font-bold`}
                placeholder="Section heading"
                value={s.heading}
                onChange={(e) => setSections((l) => l.map((x, idx) => (idx === i ? { ...x, heading: e.target.value } : x)))}
              />
              <ReorderButtons index={i} count={sections.length} onMove={(d) => setSections((l) => moveItem(l, i, d))} />
              <button
                type="button"
                title="Remove section"
                onClick={() => setSections((l) => l.filter((_, idx) => idx !== i))}
                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={Math.min(14, Math.max(4, s.text.split("\n").length + 1))}
              className={input}
              placeholder="Text. Leave an empty line between paragraphs. Start a line with • for a bullet."
              value={s.text}
              onChange={(e) => setSections((l) => l.map((x, idx) => (idx === i ? { ...x, text: e.target.value } : x)))}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => setSections((l) => [...l, { heading: "", text: "" }])}
          className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add section
        </button>
      </fieldset>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={resetToOriginal}
            disabled={!saved[slug] || saving}
            className="text-xs font-bold text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset to original text
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !meta.title.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save policy
          </button>
        </div>
      )}
    </div>
  );
}
