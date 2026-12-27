import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { api } from "../../services/api";
import { uploadPublicFile } from "../../services/uploadPublicFile";
import FilePickButtons from "../../components/common/FilePickButtons";
import { SITE_DOCUMENTS } from "../../config/siteDocuments";
import { SITE_PAGES } from "../../config/sitePages";

/** The downloadable files this page links to. A document used on several pages changes on all of them. */
export default function PageDocuments({
  pageId,
  documentKeys,
  saved,
  canEdit,
  onSaved,
}: {
  pageId: string;
  documentKeys: string[];
  saved: Record<string, { url?: string; title?: string }> | undefined;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const replace = async (key: string, title: string, file: File) => {
    try {
      const url = await uploadPublicFile(file, `document-${key}`, title);
      const fresh = await api.getSettings({ force: true });
      if (!fresh?.success) throw new Error("Could not load the current documents. Nothing was changed.");
      const res = await api.updateSetting("site_documents", { ...(fresh.data?.site_documents || {}), [key]: { url, title } });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success(`"${title}" updated. The website shows it within a minute.`);
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Documents on this page</h2>
        <p className="text-[11px] text-slate-500">Upload a new file to replace the download.</p>
      </div>
      <div className="divide-y divide-slate-100">
        {SITE_DOCUMENTS.filter((d) => documentKeys.includes(d.key)).map((d) => {
          const url = saved?.[d.key]?.url;
          const shared = !url && d.fallback ? saved?.[d.fallback]?.url : undefined;
          const others = SITE_PAGES.filter((p) => p.id !== pageId && p.documents?.includes(d.key));
          return (
            <div key={d.key} className="py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800">{d.title}</p>
                {others.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Also on:{" "}
                    {others.map((p, i) => (
                      <span key={p.id}>
                        {i > 0 && ", "}
                        <Link to={`/cms/pages/${p.id}`} className="text-sky-700 hover:underline">{p.title}</Link>
                      </span>
                    ))}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> Open current
                  </a>
                ) : shared ? (
                  <a href={shared} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-amber-700 inline-flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> Now showing: {SITE_DOCUMENTS.find((x) => x.key === d.fallback)?.title}
                  </a>
                ) : (
                  <span className="text-[11px] text-slate-500">No file uploaded in the CMS</span>
                )}
                {canEdit && <FilePickButtons pdfOnly replace={!!url} onFile={(f) => replace(d.key, d.title, f)} />}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
