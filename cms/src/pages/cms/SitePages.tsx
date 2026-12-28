import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, FileText, Hash, Image as ImageIcon, List, Zap } from "lucide-react";
import { PAGE_GROUPS, SITE_PAGES, type SitePage } from "../../config/sitePages";
import { getClientUrl } from "../../services/config";
import { useSiteContentData } from "./SitePageEditor";

/** How complete a page's CMS content is: number fields filled and image slots with an uploaded picture. */
export function pageCompleteness(page: SitePage, settings: Record<string, any>, media: Record<string, any>) {
  const fields = (page.stats || []).flatMap((g) => g.fields.map((f) => String(settings[g.settingKey]?.[f.key] ?? "").trim()));
  const images = page.images || [];
  return {
    fieldsSet: fields.filter(Boolean).length,
    fieldsTotal: fields.length,
    imagesSet: images.filter((k) => media[k]?.url).length,
    imagesTotal: images.length,
  };
}

export default function SitePages() {
  const { settings, media, loading } = useSiteContentData();
  const siteUrl = getClientUrl();

  return (
    <div className="max-w-[1400px] mx-auto pb-12 space-y-5">
      <div>
        <h1 className="text-xl font-black text-slate-900">Website Pages</h1>
        <p className="text-xs text-slate-500 mt-1">
          Every page of the public website with the numbers, images and content it shows. Open a page to edit it.
        </p>
      </div>

      {PAGE_GROUPS.map((group) => {
        const pages = SITE_PAGES.filter((p) => p.group === group);
        return (
          <section key={group} className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">{group}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {pages.map((p) => {
                const c = pageCompleteness(p, settings, media);
                return (
                  <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-2 hover:border-[#f97316] transition">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/cms/pages/${p.id}`} className="text-sm font-bold text-slate-900 hover:text-[#f97316]">
                          {p.title}
                        </Link>
                        <p className="text-[11px] font-mono text-slate-400">{p.route}</p>
                      </div>
                      {siteUrl && !p.route.endsWith("*") && (
                        <a href={`${siteUrl}${p.route}`} target="_blank" rel="noreferrer" title="Open on website" className="text-slate-400 hover:text-[#f97316] p-1">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">{p.summary}</p>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      {c.fieldsTotal > 0 && (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${c.fieldsSet === c.fieldsTotal ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
                          <Hash className="w-3 h-3" /> {loading ? "…" : `${c.fieldsSet}/${c.fieldsTotal}`} numbers
                        </span>
                      )}
                      {c.imagesTotal > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-slate-50 text-slate-600 border-slate-200">
                          <ImageIcon className="w-3 h-3" /> {loading ? "…" : `${c.imagesSet}/${c.imagesTotal}`} images uploaded
                        </span>
                      )}
                      {p.live?.length ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                          <Zap className="w-3 h-3" /> {p.live.length} live
                        </span>
                      ) : null}
                      {p.documents?.length ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-slate-50 text-slate-600 border-slate-200">
                          <FileText className="w-3 h-3" /> {p.documents.length} {p.documents.length === 1 ? "document" : "documents"}
                        </span>
                      ) : null}
                      {p.lists?.length ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200">
                          <List className="w-3 h-3" /> {p.lists.length} {p.lists.length === 1 ? "list" : "lists"}
                        </span>
                      ) : null}
                    </div>
                    <Link to={`/cms/pages/${p.id}`} className="mt-auto inline-flex items-center gap-1 text-xs font-bold text-[#f97316] hover:text-[#ea580c]">
                      Edit page <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
