import { useState, useEffect } from "react";
import { api } from "../../services/api";
import { useNavigate } from "react-router-dom";
import {
  FileText,
  FileCheck2,
  Megaphone,
  Clock,
  Image as ImageIcon,
  Mail,
  TrendingUp,
  PlusCircle,
  Newspaper,
  Calendar,
  Upload,
  Home,
  Send,
  ArrowRight,
  Eye,
  Edit,
  CheckCircle2,
  ChevronDown,
  Layers,
  Sparkles,
  Award,
  Globe,
  Database,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { SITE_PAGES } from "../../config/sitePages";
import { getClientUrl } from "../../services/config";
import { useSiteContentData } from "./SitePageEditor";
import { pageCompleteness } from "./SitePages";
import { useAuth } from "../../context/AuthContext";
import { AllowedLink, Can } from "../../components/common/Allowed";
import { CONTACT_ENQUIRIES, pageAccess } from "../../config/access";

const TONES: Record<string, string> = {
  emerald: "bg-emerald-50 text-emerald-600 border-emerald-200/50",
  blue: "bg-blue-50 text-blue-600 border-blue-200/50",
  amber: "bg-amber-50 text-amber-600 border-amber-200/50",
  purple: "bg-purple-50 text-purple-600 border-purple-200/50",
  teal: "bg-teal-50 text-teal-600 border-teal-200/50",
};

function SummaryCard({
  icon,
  tone,
  title,
  value,
  rows,
  to,
}: {
  icon: React.ReactNode;
  tone: keyof typeof TONES;
  title: string;
  value?: number;
  rows: Array<[string, number | string | undefined]>;
  /** The page it opens; left out for staff who cannot open that page. */
  to: string;
}) {
  const navigate = useNavigate();
  const { hasAny } = useAuth();
  if (!hasAny(pageAccess(to))) return null;
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="text-left bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-sm transition flex flex-col justify-between cursor-pointer"
    >
      <div className="flex items-center gap-2">
        <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${TONES[tone]}`}>{icon}</div>
        <span className="text-xs font-semibold text-slate-600">{title}</span>
      </div>
      <h3 className="text-2xl font-black text-slate-900 tracking-tight mt-3">{value ?? "—"}</h3>
      <div className="mt-2 space-y-0.5">
        {rows.map(([label, v]) => (
          <div key={label} className="flex justify-between text-[11px]">
            <span className="text-slate-500">{label}</span>
            <span className="font-bold text-slate-700">{v ?? "—"}</span>
          </div>
        ))}
      </div>
    </button>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
}

function describeAction(action: string): string {
  const verb = action.split(":")[1] || action;
  const what = action.split(":")[0].split(".")[1] || "";
  const verbs: Record<string, string> = {
    create: "Created", edit: "Edited", delete: "Deleted", publish: "Published", unpublish: "Unpublished",
    submit: "Submitted", approve: "Approved", reject: "Rejected", archive: "Archived", restore: "Restored",
    request_changes: "Requested changes",
  };
  return `${verbs[verb] || verb} ${what}`.trim();
}

export default function CMSDashboard() {
  const navigate = useNavigate();
  const siteContent = useSiteContentData();
  const siteUrl = getClientUrl();
  const [dbStats, setDbStats] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      setLoading(true);
      try {
        const [stats, cms] = await Promise.all([
          api.getDashboardStats(),
          api.getCmsSummary().catch(() => null),
        ]);
        if (stats) setDbStats(stats);
        if (cms) setSummary(cms);
      } catch (err) {
        console.error("CMSDashboard stats error:", err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  return (
    <div className="space-y-4 max-w-[1650px] mx-auto pb-12 font-sans select-none">
      {/* ═════════════════════════════════════════════════════════════
          1. HERO BANNER: Website & CMS Control Center
          ═════════════════════════════════════════════════════════════ */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#eff9f6] via-[#e5f4fb] to-[#d8f0f8] border border-[#cbe6f5] p-5 md:p-6 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-start md:items-center gap-4 z-10 max-w-2xl">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-xl bg-white/90 border border-emerald-500/20 shadow-xs flex items-center justify-center p-2 shrink-0">
            <img
              src="/islah_logo.png"
              alt="ISLAH"
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = "/logo.png";
              }}
            />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-xl md:text-2xl font-black text-[#071527] tracking-tight">
              Website &amp; CMS Control Center
            </h1>
            <p className="text-xs font-semibold text-slate-700">
              Manage. Update. Publish.
            </p>
            <p className="text-xs text-slate-600 italic font-serif pt-0.5">
              Keep our website fresh, relevant and inspiring.
            </p>
          </div>
        </div>

        {/* Right Scenery Artwork & Calligraphy */}
        <div className="relative z-10 flex items-center gap-4 shrink-0 self-end md:self-center pr-2">
          <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/hero_seedling.png"
              alt="Together for a Better Tomorrow"
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          </div>
          <div className="text-right font-serif">
            <p className="text-lg md:text-xl italic font-black text-[#004724] tracking-tight leading-tight">
              Together for
            </p>
            <p className="text-lg md:text-xl italic font-black text-[#004724] tracking-tight leading-tight">
              a Better Tomorrow
            </p>
          </div>
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          2. KPI CARDS — all figures come from /admin/cms-summary
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <SummaryCard
          icon={<FileText className="w-4 h-4" />}
          tone="emerald"
          title="News & Events"
          value={summary?.content.published}
          rows={[
            ["Drafts", summary?.content.drafts],
            ["Under review", summary?.content.underReview],
            ["Scheduled", summary?.content.scheduled],
          ]}
          to="/news"
        />
        <SummaryCard
          icon={<FileCheck2 className="w-4 h-4" />}
          tone="blue"
          title="Published Content"
          value={summary ? summary.published.news + summary.published.programmes + summary.published.documents : undefined}
          rows={[
            ["Announcements live", summary?.published.announcements],
            ["Programmes", summary?.published.programmes],
            ["Reports & documents", summary?.published.documents],
          ]}
          to="/publications"
        />
        <SummaryCard
          icon={<Clock className="w-4 h-4" />}
          tone="amber"
          title="Pending Approvals"
          value={summary ? summary.pendingApprovals.content + summary.pendingApprovals.awaitingPublish + summary.pendingApprovals.programmeUpdates + summary.pendingApprovals.documents : undefined}
          rows={[
            ["Content to review", summary?.pendingApprovals.content],
            ["Programme updates", summary?.pendingApprovals.programmeUpdates],
            ["Documents", summary?.pendingApprovals.documents],
          ]}
          to="/cms/approvals"
        />
        <SummaryCard
          icon={<ImageIcon className="w-4 h-4" />}
          tone="purple"
          title="Media Library"
          value={summary ? summary.media.images + summary.media.videos + summary.media.documents : undefined}
          rows={[
            ["Images", summary?.media.images],
            ["Videos", summary?.media.videos],
            ["Storage used", summary ? formatBytes(summary.media.storageBytes) : undefined],
          ]}
          to="/media"
        />
        <SummaryCard
          icon={<Mail className="w-4 h-4" />}
          tone="teal"
          title="Website Enquiries"
          value={summary?.enquiries.total}
          rows={[
            ["Unread", summary?.enquiries.unread],
            ["Pending response", summary?.enquiries.pending],
            ["Resolved", summary?.enquiries.resolved],
          ]}
          to={CONTACT_ENQUIRIES}
        />
      </div>

      {/* ═════════════════════════════════════════════════════════════
          3. MIDDLE SECTION: ANALYTICS + CONTENT OVERVIEW + QUICK ACTIONS
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Col 1: Recent publishing activity (spec 2.1 — activity, who, when) */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Recent Publishing Activity</h3>
            <span className="text-[11px] text-slate-500">
              {summary?.generatedAt ? `Updated ${new Date(summary.generatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
          </div>
          <div className="flex-1 divide-y divide-slate-100 mt-1">
            {loading && !summary ? (
              <p className="text-xs text-slate-400 py-6 text-center">Loading…</p>
            ) : summary?.activity?.length ? (
              summary.activity.map((a: any, i: number) => (
                <div key={i} className="flex items-center justify-between py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800">{describeAction(a.action)}</span>
                    <span className="text-slate-500"> · {a.resourceType?.replace(/_/g, " ")}</span>
                  </div>
                  <div className="text-right shrink-0 pl-3">
                    <div className="text-slate-700 font-medium">{a.by}</div>
                    <div className="text-[10px] text-slate-400">{new Date(a.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 py-6 text-center">No publishing activity recorded yet.</p>
            )}
          </div>
        </div>

        {/* Col 2: Content Overview (3 cols on lg) */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Content Overview</h3>
            <AllowedLink to="/news" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
              <span>View All</span>
              <ArrowRight className="w-3 h-3" />
            </AllowedLink>
          </div>

          <div className="space-y-2.5 my-auto">
            {/* News Articles */}
            <AllowedLink to="/news" className="flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 transition">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Newspaper className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700">News Articles</span>
              </div>
              <span className="text-xs font-black text-slate-900">{dbStats?.totalNews ?? 0}</span>
            </AllowedLink>

            {/* Events */}
            <AllowedLink to="/news" className="flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 transition">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700">Events</span>
              </div>
              <span className="text-xs font-black text-slate-900">{dbStats?.upcomingEvents?.length ?? 0}</span>
            </AllowedLink>

            {/* Success Stories */}
            <AllowedLink to="/stories" className="flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 transition">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-teal-50 text-teal-600 flex items-center justify-center">
                  <Award className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700">Success Stories</span>
              </div>
              <span className="text-xs font-black text-slate-900">{dbStats?.totalStories ?? 0}</span>
            </AllowedLink>

            {/* Programme Updates */}
            <AllowedLink to="/programmes" className="flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 transition">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Layers className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700">Programme Updates</span>
              </div>
              <span className="text-xs font-black text-slate-900">{dbStats?.settings?.homepage_stats?.activePrograms ?? 0}</span>
            </AllowedLink>

            {/* Reports & Documents */}
            <AllowedLink to="/publications" className="flex items-center justify-between p-1.5 rounded-md hover:bg-slate-50 transition">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center">
                  <FileText className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-slate-700">Reports &amp; Documents</span>
              </div>
              <span className="text-xs font-black text-slate-900">{dbStats?.totalPublications ?? 0}</span>
            </AllowedLink>
          </div>
        </div>

        {/* Col 3: Quick Actions (3 cols on lg) */}
        <Can do={["cms.settings:edit", "cms.news:create", "cms.media:create"]}>
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col justify-between">
            <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">Quick Actions</h3>

            <div className="grid grid-cols-2 gap-2 my-auto">
              {/* Publish Announcement */}
              <Can do="cms.settings:edit">
                <button
                  onClick={() => navigate("/settings?tab=announcements")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Megaphone className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Publish Announcement</span>
                </button>
              </Can>

              {/* Add News Article */}
              <Can do="cms.news:create">
                <button
                  onClick={() => navigate("/news")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Newspaper className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Add News Article</span>
                </button>
              </Can>

              {/* Add Event */}
              <Can do="cms.news:create">
                <button
                  onClick={() => navigate("/news")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Calendar className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Add Event</span>
                </button>
              </Can>

              {/* Upload Media */}
              <Can do="cms.media:create">
                <button
                  onClick={() => navigate("/media")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Upload className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Upload Media</span>
                </button>
              </Can>

              {/* Manage Homepage */}
              <Can do="cms.settings:edit">
                <button
                  onClick={() => navigate("/cms/pages/home")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Home className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Manage Homepage</span>
                </button>
              </Can>

              {/* Publish Update */}
              <Can do="cms.news:create">
                <button
                  onClick={() => navigate("/news")}
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Send className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Publish Update</span>
                </button>
              </Can>
            </div>
          </div>
        </Can>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          4. LOWER SECTION: PAGE MANAGEMENT + HOMEPAGE SECTIONS + ACTIVITY
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Website pages: what each page has in the CMS (numbers filled, images uploaded) */}
        <Can do="cms.settings:view">
          <div className="lg:col-span-9 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Website Pages</h3>
              <AllowedLink to="/cms/pages" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>All pages</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5">Page</th>
                    <th className="py-2.5">Route</th>
                    <th className="py-2.5">Numbers set</th>
                    <th className="py-2.5">Images uploaded</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SITE_PAGES.filter((pg) => pg.stats?.length || pg.images?.length).map((pg) => {
                    const c = pageCompleteness(pg, siteContent.settings, siteContent.media);
                    return (
                      <tr key={pg.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-2 font-bold text-slate-800">{pg.title}</td>
                        <td className="py-2 font-mono text-[11px] text-slate-500">{pg.route}</td>
                        <td className="py-2 text-slate-600">{c.fieldsTotal ? `${c.fieldsSet} / ${c.fieldsTotal}` : "—"}</td>
                        <td className="py-2 text-slate-600">{c.imagesTotal ? `${c.imagesSet} / ${c.imagesTotal}` : "—"}</td>
                        <td className="py-2 text-right">
                          <div className="inline-flex items-center gap-1.5 text-slate-400">
                            {siteUrl && (
                              <a href={`${siteUrl}${pg.route}`} target="_blank" rel="noreferrer" className="hover:text-[#f97316] p-1" title="Open on website">
                                <Eye className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <AllowedLink to={`/cms/pages/${pg.id}`} className="hover:text-blue-600 p-1" title="Edit page">
                              <Edit className="w-3.5 h-3.5" />
                            </AllowedLink>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Can>

        {/* Col 3: Recent Activity (3 cols on lg) */}
        <Can do="cms.news:view">
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Recent Content Updates</h3>
              <AllowedLink to="/news" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="space-y-3 my-auto">
              {dbStats?.recentNews && dbStats.recentNews.length > 0 ? (
                dbStats.recentNews.slice(0, 4).map((item: any, idx: number) => (
                  <div key={item._id || idx} className="flex items-start gap-2.5">
                    <div className="w-6 h-6 rounded-md bg-orange-50 text-[#f97316] flex items-center justify-center shrink-0 mt-0.5">
                      {item.isUpcoming ? <Calendar className="w-3.5 h-3.5" /> : <Newspaper className="w-3.5 h-3.5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-800 leading-tight truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-600 truncate">{[item.category, item.location].filter(Boolean).join(" • ")}</p>
                      <p className="text-[10px] text-slate-400">{item.date ? new Date(item.date).toLocaleDateString("en-IN") : "Recent"}</p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">No recent content recorded in database</p>
              )}
            </div>
          </div>
        </Can>
      </div>
    </div>
  );
}

