import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, ExternalLink, Image as ImageIcon, Loader2, Pencil, RefreshCw, Save, Trash2, Upload, Zap } from "lucide-react";
import { api } from "../../services/api";
import { getClientUrl } from "../../services/config";
import { useAuth } from "../../context/AuthContext";
import { findSitePage, type StatGroup } from "../../config/sitePages";
import { SYSTEM_SLOTS, slotCategory } from "../MediaManager";
import ContactOfficesEditor from "./ContactOfficesEditor";
import PartnersEditor from "./PartnersEditor";
import AnnualReportsEditor from "./AnnualReportsEditor";
import OutcomesEditor from "./OutcomesEditor";
import PageContentEditor from "./PageContentEditor";
import PoliciesDirectoryEditor from "./PoliciesDirectoryEditor";
import PageDocuments from "./PageDocuments";
import SharedDataPanel from "./SharedDataPanel";
import LegalStatusEditor from "./LegalStatusEditor";
import { figureForField, pagesForFigure } from "../../config/impactFigures";
import { Link2 } from "lucide-react";

/** Everything a page editor needs, loaded once: settings (incl. live counts), media and list counts. */
export function useSiteContentData() {
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [media, setMedia] = useState<Record<string, any>>({});
  const [counts, setCounts] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);

  const load = async (force = false) => {
    setLoading(true);
    try {
      const [s, m, stats] = await Promise.all([
        api.getSettings({ force }),
        api.listMedia(undefined, { force }),
        api.getDashboardStats({ force }).catch(() => null),
      ]);
      if (s?.success && s.data) setSettings(s.data);
      if (m?.success && Array.isArray(m.data)) {
        setMedia(Object.fromEntries(m.data.map((item: any) => [item.key, item])));
      }
      if (stats) setCounts(stats);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, []);

  return { settings, media, counts, loading, reload: () => load(true) };
}

function StatGroupEditor({
  group,
  saved,
  master,
  canEdit,
  onSaved,
}: {
  group: StatGroup;
  saved: Record<string, any> | undefined;
  /** Master impact figures ("impact_figures"): linked fields read and save here. */
  master: Record<string, any> | undefined;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const linkOf = (key: string) => figureForField(group.settingKey, key);
  const initial = useMemo(
    () =>
      Object.fromEntries(
        group.fields.map((f) => {
          const fig = linkOf(f.key);
          const own = String(saved?.[f.key] ?? "");
          return [f.key, fig ? String(master?.[fig.id] ?? "") || own : own];
        })
      ),
    [group, saved, master]
  );
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setValues(initial), [initial]);

  const dirty = group.fields.some((f) => (values[f.key] ?? "") !== (initial[f.key] ?? ""));

  const save = async () => {
    setSaving(true);
    try {
      // Other pages may show other fields of the same setting: keep them.
      const cleaned = Object.fromEntries(group.fields.map((f) => [f.key, (values[f.key] || "").trim()]));
      // Linked figures go to the master record too, so every page shows the same number.
      const masterPatch = Object.fromEntries(
        group.fields.flatMap((f) => {
          const fig = linkOf(f.key);
          return fig ? [[fig.id, cleaned[f.key]]] : [];
        })
      );
      if (Object.keys(masterPatch).length) {
        const m = await api.updateSetting("impact_figures", { ...(master || {}), ...masterPatch });
        if (!m?.success) throw new Error(m?.message || "Could not save the linked figures");
      }
      const res = await api.updateSetting(group.settingKey, { ...(saved || {}), ...cleaned });
      if (res?.success) {
        toast.success(`${group.title} saved. The website shows it within a few minutes.`);
        onSaved();
      } else {
        toast.error(res?.message || "Could not save");
      }
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">{group.title}</h3>
        {canEdit && (
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold transition"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {group.fields.map((f) => (
          <label key={f.key} className="block">
            <span className="text-[11px] font-semibold text-slate-600">{f.label}</span>
            <input
              value={values[f.key] ?? ""}
              disabled={!canEdit}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              placeholder="Not set — hidden on the website"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50"
            />
            {linkOf(f.key) && (
              <span className="mt-1 flex items-center gap-1 text-[10px] text-sky-700">
                <Link2 className="w-3 h-3 shrink-0" />
                <span>
                  Shared by {pagesForFigure(linkOf(f.key)!).join(", ")}.{" "}
                  <Link to="/cms/impact-figures" className="font-bold hover:underline">All figures</Link>
                </span>
              </span>
            )}
          </label>
        ))}
      </div>
      <p className="text-[10px] text-slate-400">Type the figure as it should read, e.g. 5,000+. Leave a field empty to hide it.</p>
    </div>
  );
}

function ImageSlot({
  slotKey,
  current,
  canUpload,
  canRemove,
  onChanged,
}: {
  slotKey: string;
  current: any;
  canUpload: boolean;
  canRemove: boolean;
  onChanged: () => void;
}) {
  const slot = SYSTEM_SLOTS.find((s) => s.key === slotKey);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const preview = current?.thumbnailUrl || current?.url;

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("key", slotKey);
      fd.append("title", current?.title || slot?.defaultDescription || slotKey);
      fd.append("category", slot ? slotCategory(slot.section) : "general");
      fd.append("mediaType", slot?.mediaType === "video" ? "video" : "photo");
      fd.append("altText", current?.altText || slot?.defaultDescription || "");
      fd.append("file", file);
      const res = await api.uploadMedia(fd);
      if (res?.success) {
        toast.success("Image replaced. The website shows it within a few minutes.");
        onChanged();
      } else {
        toast.error(res?.message || "Upload failed");
      }
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Remove this image? The website goes back to its built-in picture.")) return;
    setBusy(true);
    try {
      const res = await api.deleteMedia(slotKey);
      if (res?.success) {
        toast.success("Image removed.");
        onChanged();
      } else toast.error(res?.message || "Could not remove");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
      <div className="aspect-video bg-slate-100 flex items-center justify-center relative">
        {preview ? (
          <img src={preview} alt={current?.altText || slotKey} className="w-full h-full object-cover" />
        ) : (
          <div className="text-center px-3">
            <ImageIcon className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-[10px] text-slate-500 mt-1">Using the website's built-in image</p>
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#f97316]" />
          </div>
        )}
      </div>
      <div className="p-2.5 flex-1 flex flex-col gap-1.5">
        <p className="text-xs font-bold text-slate-800 truncate">{slot?.slotLabel || slotKey}</p>
        {slot?.suggestedDimensions && <p className="text-[10px] text-slate-400">{slot.suggestedDimensions}</p>}
        <div className="flex gap-1.5 mt-auto">
          {canUpload && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
            >
              <Upload className="w-3 h-3" /> {preview ? "Replace" : "Upload"}
            </button>
          )}
          {canRemove && preview && (
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              title="Remove and use the built-in image"
              className="px-2 py-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f);
          }}
        />
      </div>
    </div>
  );
}

/** The page's top banner: small badge, heading and description (setting "page_headings", by page address). */
function PageHeadingEditor({
  route,
  all,
  canEdit,
  onSaved,
}: {
  route: string;
  all: Record<string, { badge?: string; title?: string; description?: string }> | undefined;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const initial = useMemo(
    () => ({ badge: all?.[route]?.badge || "", title: all?.[route]?.title || "", description: all?.[route]?.description || "" }),
    [all, route]
  );
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setV(initial), [initial]);
  const dirty = v.badge !== initial.badge || v.title !== initial.title || v.description !== initial.description;

  const save = async () => {
    setSaving(true);
    try {
      const entry = { badge: v.badge.trim(), title: v.title.trim(), description: v.description.trim() };
      const next = { ...(all || {}) };
      if (entry.badge || entry.title || entry.description) next[route] = entry;
      else delete next[route];
      const res = await api.updateSetting("page_headings", next);
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Page heading saved. The website shows it within a few minutes.");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const field = "mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 outline-none focus:border-[#f97316] disabled:bg-slate-50";
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Page heading</h2>
        <p className="text-[11px] text-slate-500">
          The banner at the top of this page. Leave a box empty to keep the text the page has now.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-600">Small label above the heading</span>
          <input className={field} disabled={!canEdit} value={v.badge} onChange={(e) => setV({ ...v, badge: e.target.value })} placeholder="e.g. JOIN THE MOVEMENT" />
        </label>
        <label className="block md:col-span-2">
          <span className="text-[11px] font-semibold text-slate-600">Heading</span>
          <input className={field} disabled={!canEdit} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="Keep current heading" />
        </label>
        <label className="block md:col-span-3">
          <span className="text-[11px] font-semibold text-slate-600">Description</span>
          <textarea rows={3} className={field} disabled={!canEdit} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="Keep current description" />
        </label>
      </div>
      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold transition"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save heading
          </button>
        </div>
      )}
    </section>
  );
}

export default function SitePageEditor() {
  const { pageId = "" } = useParams();
  const page = findSitePage(pageId);
  const { can } = useAuth();
  const { settings, media, counts, loading, reload } = useSiteContentData();
  const siteUrl = getClientUrl();
  const [editingContent, setEditingContent] = useState(false);
  // Patient pages share their wording, so any published patient opens them.
  const onePerPatient = Boolean(page?.route.endsWith("*"));
  const [patientSlug, setPatientSlug] = useState("");
  useEffect(() => {
    if (onePerPatient) api.firstPublishedPatient().then(setPatientSlug);
  }, [onePerPatient]);

  if (!page) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-3">
        <p className="text-sm text-slate-600">That page is not in the website page list.</p>
        <Link to="/cms/pages" className="text-xs font-bold text-[#f97316]">Back to website pages</Link>
      </div>
    );
  }

  const live = settings.live_counts || {};
  const route = onePerPatient ? patientSlug && page.route.replace("*", patientSlug) : page.route;

  return (
    <div className="max-w-[1400px] mx-auto pb-12 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="space-y-1">
          <Link to="/cms/pages" className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#f97316]">
            <ArrowLeft className="w-3 h-3" /> Website pages
          </Link>
          <h1 className="text-xl font-black text-slate-900">{page.title}</h1>
          <p className="text-xs text-slate-500">
            <span className="font-mono">{page.route}</span> · {page.summary}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("cms.settings:edit") && (
            <button
              type="button"
              onClick={() => setEditingContent(true)}
              disabled={loading || !route}
              title={route ? undefined : "Publish a patient appeal first"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-50 text-white text-xs font-bold"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit text & photos
            </button>
          )}
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          {siteUrl && route && (
            <a
              href={`${siteUrl}${route}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              Open on website <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {editingContent && (
        <PageContentEditor
          title={page.title}
          route={route}
          settings={settings}
          canUpload={can("cms.media:create")}
          onClose={() => setEditingContent(false)}
          onSaved={reload}
        />
      )}

      {page.route !== "/" && !page.route.endsWith("*") && (
        <PageHeadingEditor
          route={page.route.replace(/\/+$/, "")}
          all={settings.page_headings}
          canEdit={can("cms.settings:edit")}
          onSaved={reload}
        />
      )}

      {page.live?.length ? (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Counted automatically</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {page.live.map((l) => (
              <div key={l.countKey} className="bg-emerald-50/60 border border-emerald-200/70 rounded-xl p-3">
                <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                  <Zap className="w-3 h-3" /> Live
                </div>
                <p className="text-xl font-black text-slate-900 mt-1">{live[l.countKey] ?? "—"}</p>
                <p className="text-[11px] text-slate-600">{l.label}</p>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-400">These come from the records in the CMS and update on the website by themselves.</p>
        </section>
      ) : null}

      {page.stats?.length ? (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Numbers you enter</h2>
          {page.stats.map((g) => (
            <StatGroupEditor
              key={g.settingKey}
              group={g}
              saved={settings[g.settingKey]}
              master={settings.impact_figures}
              canEdit={can("cms.settings:edit")}
              onSaved={reload}
            />
          ))}
        </section>
      ) : null}

      {page.editor === "contactOffices" && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Page content</h2>
          <ContactOfficesEditor saved={settings.contact_offices} canEdit={can("cms.settings:edit")} onSaved={reload} />
        </section>
      )}

      {page.editor === "annualReports" && (
        <AnnualReportsEditor saved={settings.annual_reports_data} canEdit={can("cms.settings:edit")} onSaved={reload} />
      )}

      {page.editor === "outcomes" && (
        <OutcomesEditor saved={settings.outcomes_settings} canEdit={can("cms.settings:edit")} onSaved={reload} />
      )}

      {page.editor === "policies" && (
        <PoliciesDirectoryEditor saved={settings.policies_page} canEdit={can("cms.settings:edit")} onSaved={reload} />
      )}

      {page.editor === "legalStatus" && !loading && (
        <LegalStatusEditor
          profile={settings.org_profile}
          saved={settings.legal_page}
          canEdit={can("cms.settings:edit")}
          canUpload={can("cms.media:create")}
          onSaved={reload}
        />
      )}

      {page.editor === "partners" && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Page content</h2>
          <PartnersEditor
            saved={settings.home_partners}
            canEdit={can("cms.settings:edit")}
            canUpload={can("cms.media:create")}
            onSaved={reload}
          />
        </section>
      )}

      {page.documents?.length ? (
        <PageDocuments
          pageId={page.id}
          documentKeys={page.documents}
          saved={settings.site_documents}
          canEdit={can("cms.settings:edit") && can("cms.media:create")}
          onSaved={reload}
        />
      ) : null}

      {page.images?.length ? (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Images</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            {page.images.map((key) => (
              <ImageSlot
                key={key}
                slotKey={key}
                current={media[key]}
                canUpload={can("cms.media:create")}
                canRemove={can("cms.media:delete")}
                onChanged={reload}
              />
            ))}
          </div>
        </section>
      ) : null}

      {page.lists?.length ? (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Content on this page</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {page.lists.map((l) => (
              <Link
                key={l.to + l.label}
                to={l.to}
                className="bg-white rounded-xl border border-slate-200 p-3.5 hover:border-[#f97316] transition flex items-center justify-between group"
              >
                <div>
                  <p className="text-xs font-bold text-slate-800">{l.label}</p>
                  {l.countKey && <p className="text-[11px] text-slate-500 mt-0.5">{counts[l.countKey] ?? "—"} records</p>}
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#f97316]" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <SharedDataPanel pageId={page.id} settings={settings} />
    </div>
  );
}
