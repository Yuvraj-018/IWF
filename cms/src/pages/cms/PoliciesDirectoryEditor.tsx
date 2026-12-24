import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ExternalLink, Loader2, Pencil, Save } from "lucide-react";
import { api } from "../../services/api";
import FilePickButtons from "../../components/common/FilePickButtons";
import { POLICY_SLUGS, hasPolicyContent, originalPolicy, policyKey, type SavedPolicy } from "../../config/policies";
import { POLICY_DESCRIPTIONS } from "../../config/policyDescriptions";

const input =
  "w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50";

/**
 * Website Pages › Policies directory: every policy with its PDF, card description and a link to its text.
 * Card text is in "policies_page"; each policy (text, date, PDF) is its own "policy_<slug>" setting.
 */
export default function PoliciesDirectoryEditor({
  saved,
  canEdit,
  onSaved,
}: {
  saved: { compendiumText?: string; items?: Record<string, { title?: string; desc?: string }> } | undefined;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [policies, setPolicies] = useState<Record<string, SavedPolicy>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [desc, setDesc] = useState<Record<string, string>>({});
  const [compendium, setCompendium] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getSettingsCategory("policies")
      .then((all) => {
        const found: Record<string, SavedPolicy> = {};
        for (const slug of POLICY_SLUGS) if (hasPolicyContent(all[policyKey(slug)])) found[slug] = all[policyKey(slug)];
        setPolicies(found);
        setState("ready");
      })
      .catch(() => setState("error"));
  }, []);

  useEffect(() => {
    setDesc(Object.fromEntries(POLICY_SLUGS.map((s) => [s, saved?.items?.[s]?.desc || POLICY_DESCRIPTIONS[s] || ""])));
    setCompendium(saved?.compendiumText || "");
  }, [saved]);

  const uploadPdf = async (slug: (typeof POLICY_SLUGS)[number], file: File) => {
    try {
      const up = await api.uploadSingleFile(file);
      const url = up?.file?.url;
      if (!up?.success || !url) throw new Error(up?.message || "Upload failed");
      // Read again just before saving, so text edited elsewhere is not overwritten.
      const all = await api.getSettingsCategory("policies");
      const current = all[policyKey(slug)];
      const next = { ...(hasPolicyContent(current) ? current : originalPolicy(slug)), pdfUrl: url };
      const res = await api.updateSetting(policyKey(slug), next, "policies");
      if (!res?.success) throw new Error(res?.message || "Could not save");
      setPolicies((p) => ({ ...p, [slug]: next }));
      toast.success(`PDF updated for "${next.title}".`);
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    }
  };

  const saveText = async () => {
    setSaving(true);
    try {
      const fresh = await api.getSettings({ force: true });
      if (!fresh?.success) throw new Error("Could not load the current text. Nothing was saved.");
      const current = fresh.data?.policies_page || {};
      const items = { ...(current.items || {}) };
      for (const s of POLICY_SLUGS) items[s] = { ...(items[s] || {}), desc: (desc[s] || "").trim() };
      const res = await api.updateSetting("policies_page", { ...current, compendiumText: compendium.trim(), items });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Descriptions saved. The website shows them within a few minutes.");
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
      onClick={saveText}
      disabled={saving}
      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold shrink-0"
    >
      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save descriptions
    </button>
  );

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Policies ({POLICY_SLUGS.length})</h2>
          <p className="text-[11px] text-slate-500">
            For an amendment: press Edit text to change the wording and date, and upload the new PDF. A PDF goes live as soon as it is
            uploaded.
          </p>
        </div>
        {saveButton}
      </div>
      <label className="block">
        <span className="text-[11px] font-semibold text-slate-600">Text in the compendium download box</span>
        <textarea
          rows={2}
          disabled={!canEdit}
          className={`${input} mt-1`}
          value={compendium}
          placeholder="Empty: keeps the current text"
          onChange={(e) => setCompendium(e.target.value)}
        />
      </label>
      {state === "error" && <p className="text-xs text-rose-600">Could not load the saved policies. Refresh the page to try again.</p>}
      <div className="divide-y divide-slate-100">
        {POLICY_SLUGS.map((slug) => {
          const p = policies[slug] || originalPolicy(slug);
          return (
            <div key={slug} className="py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-bold text-slate-900">{p.title}</p>
                <p className="text-[11px] text-slate-500">{p.effectiveDate ? `Effective ${p.effectiveDate}` : "No effective date"}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/cms/policies?policy=${slug}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                  >
                    <Pencil className="w-3 h-3" /> Edit text
                  </Link>
                  {canEdit && state === "ready" && (
                    <FilePickButtons pdfOnly replace={!!p.pdfUrl} onFile={(f) => uploadPdf(slug, f)} />
                  )}
                  {p.pdfUrl ? (
                    <a href={p.pdfUrl} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" /> Open PDF
                    </a>
                  ) : (
                    state === "ready" && <span className="text-[11px] text-slate-500">No PDF of its own yet</span>
                  )}
                </div>
              </div>
              <label className="block min-w-0">
                <span className="text-[11px] font-semibold text-slate-600">Description on the card</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  className={`${input} mt-1`}
                  value={desc[slug] ?? ""}
                  onChange={(e) => setDesc((d) => ({ ...d, [slug]: e.target.value }))}
                />
              </label>
            </div>
          );
        })}
      </div>
      <div className="flex justify-end">{saveButton}</div>
    </section>
  );
}
