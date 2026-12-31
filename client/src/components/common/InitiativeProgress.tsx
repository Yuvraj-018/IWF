import { useEffect, useState } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { apiRequest } from "@/services/apiClient";

interface PublicInitiative {
  id: string;
  title: string;
  status: string;
  location?: string;
  progressPct?: number;
  targetCommunity?: string;
  shortDescription?: string;
  publicDescription?: string;
  expectedOutcomes?: string[];
  lastUpdated?: string;
  update: null | {
    periodFrom: string;
    periodTo: string;
    activities: string;
    outputs?: string;
    outcomes?: string;
    beneficiariesReached?: number;
    countingMethod?: string;
  };
}

const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Programme pages of a work area that its cards above do not already open. */
const MORE_PAGES: Record<string, Array<{ title: string; href: string }>> = {
  AGR: [{ title: "Water Conservation & Irrigation", href: "/programs/agriculture/water-conservation" }],
  HRR: [
    { title: "Food & Nutrition Support", href: "/programs/relief-and-rehabilitation/food-nutrition" },
    { title: "Marriage Assistance Programme", href: "/programs/relief-and-rehabilitation/marriage-assistance" },
    { title: "Widows & Orphans Care", href: "/programs/relief-and-rehabilitation/widows-orphans" },
  ],
  SLE: [
    { title: "Community Skill Centre (CSC)", href: "/programs/skills-development/community-skill-centre" },
    { title: "Vocational Training Workshops", href: "/programs/skills-development/vocational-training-workshops" },
    { title: "Entrepreneur Development", href: "/programs/entrepreneur-development" },
  ],
  WYE: [
    { title: "Financial Literacy for Women", href: "/programs/women-empowerment/financial-literacy" },
    { title: "Gender Equality & Advocacy", href: "/programs/women-empowerment/gender-equality" },
    { title: "Rural Women Entrepreneurship", href: "/programs/women-empowerment/rural-women-entrepreneurship" },
    { title: "Widows & Vulnerable Women Support", href: "/programs/women-empowerment/widows-vulnerable-women" },
  ],
};

function MorePages({ sector }: { sector: string }) {
  const pages = MORE_PAGES[sector];
  if (!pages) return null;
  return (
    <section id="more-programmes" className="py-12 bg-white border-t border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl md:text-3xl font-bold text-[#071527]">More of our work in this area</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {pages.map((p) => (
            <a
              key={p.href}
              href={p.href}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-brand-orange px-4 py-4 text-sm font-semibold text-[#071527] transition-colors"
            >
              {p.title}
              <ArrowRight className="w-4 h-4 shrink-0 text-brand-orange rtl:-scale-x-100" aria-hidden />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Initiatives of one work area published in the CMS, with their newest approved report. Nothing published, nothing shown. */
export default function InitiativeProgress({ sector }: { sector: string }) {
  const [items, setItems] = useState<PublicInitiative[]>([]);

  useEffect(() => {
    let current = true;
    apiRequest<{ data?: PublicInitiative[] }>(`/public/programmes?sector=${sector}`)
      .then((res) => current && setItems(res.data || []))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [sector]);

  if (!items.length) return <MorePages sector={sector} />;
  return (
    <>
    <section id="initiative-progress" className="py-14 bg-slate-50 border-t border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl md:text-3xl font-bold text-[#071527]">Our initiatives and their progress</h2>
        <p className="text-slate-600 text-sm mt-2 max-w-2xl">Reports are checked and approved by ISLAH before they appear here.</p>
        <div className={`grid grid-cols-1 gap-6 mt-8 ${items.length > 1 ? "lg:grid-cols-2" : ""}`}>
          {items.map((i) => (
            <article key={i.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col" data-no-edit>
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-bold text-[#071527]">{i.title}</h3>
                <span className="shrink-0 text-xs font-semibold text-slate-700 bg-slate-100 rounded-full px-3 py-1">{i.status}</span>
              </div>
              {i.location && (
                <p className="flex items-center gap-1.5 text-sm text-slate-600 mt-1">
                  <MapPin className="w-3.5 h-3.5" aria-hidden /> {i.location}
                </p>
              )}
              {(i.shortDescription || i.publicDescription) && (
                <p className="text-sm text-slate-700 leading-relaxed mt-3 whitespace-pre-line">{i.shortDescription || i.publicDescription}</p>
              )}
              {i.targetCommunity && (
                <p className="text-sm text-slate-700 mt-3">
                  <b>For:</b> {i.targetCommunity}
                </p>
              )}
              {Boolean(i.progressPct) && (
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-slate-600 mb-1">
                    <span>Work done</span>
                    <span className="font-semibold">{i.progressPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={i.progressPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${i.title}: work done`}>
                    <div className="h-full bg-brand-orange" style={{ width: `${i.progressPct}%` }} />
                  </div>
                </div>
              )}
              {i.update && (
                <div className="mt-5 pt-4 border-t border-slate-100 text-sm text-slate-700 space-y-2">
                  <p className="font-semibold text-[#071527]">
                    {day(i.update.periodFrom)} to {day(i.update.periodTo)}
                  </p>
                  <p className="whitespace-pre-line">{i.update.activities}</p>
                  {i.update.outputs && <p className="whitespace-pre-line">{i.update.outputs}</p>}
                  {i.update.outcomes && (
                    <p className="whitespace-pre-line">
                      <b>What changed:</b> {i.update.outcomes}
                    </p>
                  )}
                  {Boolean(i.update.beneficiariesReached) && (
                    <p>
                      <b>{i.update.beneficiariesReached!.toLocaleString("en-IN")} people reached</b>
                      {i.update.countingMethod ? ` (${i.update.countingMethod})` : ""}
                    </p>
                  )}
                </div>
              )}
              {i.lastUpdated && <p className="text-xs text-slate-500 mt-auto pt-4">Last updated {day(i.lastUpdated)}</p>}
            </article>
          ))}
        </div>
      </div>
    </section>
    <MorePages sector={sector} />
    </>
  );
}
