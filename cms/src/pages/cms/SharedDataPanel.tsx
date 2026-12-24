import { Link } from "react-router-dom";
import { ArrowRight, Link2 } from "lucide-react";
import { sharedForPage, type SharedItem } from "../../config/sharedData";
import { findSitePage } from "../../config/sitePages";

function Row({ item, pageId, settings }: { item: SharedItem; pageId: string; settings: Record<string, any> }) {
  const value = item.value(settings);
  const here = item.editTo === `/cms/pages/${pageId}`;
  const others = item.pages === "all" ? [] : item.pages.filter((p) => p !== pageId);
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-800">{item.label}</p>
        <p className="text-[11px] text-slate-600 break-words">{value || "Not set in the CMS"}</p>
        {(others.length > 0 || item.alsoOn) && (
          <p className="text-[11px] text-slate-500 mt-0.5">
            Also on:{" "}
            {others.map((id, i) => (
              <span key={id}>
                {i > 0 && ", "}
                <Link to={`/cms/pages/${id}`} className="text-sky-700 hover:underline">{findSitePage(id)?.title || id}</Link>
              </span>
            ))}
            {others.length > 0 && item.alsoOn ? ", " : ""}
            {item.alsoOn}
          </p>
        )}
      </div>
      {here ? (
        <span className="text-[11px] font-semibold text-emerald-700 shrink-0">Edited on this page</span>
      ) : (
        <Link to={item.editTo} className="inline-flex items-center gap-1 text-xs font-bold text-[#f97316] hover:text-[#ea580c] shrink-0">
          Edit in {item.editLabel} <ArrowRight className="w-3 h-3" />
        </Link>
      )}
    </div>
  );
}

/** What this page shares with other pages, with a link to the one place where each item is changed. */
export default function SharedDataPanel({ pageId, settings }: { pageId: string; settings: Record<string, any> }) {
  const { own, everywhere } = sharedForPage(pageId);
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div>
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Link2 className="w-4 h-4 text-sky-700" /> Shared information
        </h2>
        <p className="text-[11px] text-slate-500">Used in more than one place. Change it once and every place updates.</p>
      </div>
      {own.length > 0 && (
        <div className="divide-y divide-slate-100">
          {own.map((i) => <Row key={i.id} item={i} pageId={pageId} settings={settings} />)}
        </div>
      )}
      <div>
        <h3 className="text-[11px] font-bold text-slate-500">On every page (header and footer)</h3>
        <div className="divide-y divide-slate-100">
          {everywhere.map((i) => <Row key={i.id} item={i} pageId={pageId} settings={settings} />)}
        </div>
      </div>
    </section>
  );
}
