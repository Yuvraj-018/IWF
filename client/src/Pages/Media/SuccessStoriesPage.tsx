import { useState, useMemo, useEffect } from "react";
import { Search, ArrowRight, Play, Quote, Sparkles, Loader2 } from "lucide-react";
import { MediaSubpageHero } from "@/components/media/MediaSubpageHero";
import { ActionStrip } from "@/components/media/ActionStrip";
import { StoryModal } from "@/components/media/StoryModal";
import { VideoModal } from "@/components/media/MediaLightboxModals";
import { MediaLayout } from "@/components/media/MediaLayout";
import { SUCCESS_STORIES_DATA } from "@/content/mediaContent";
import type { SuccessStoryItem } from "@/content/mediaContent";
import { fetchSuccessStories } from "@/services/storyService";
import { useMedia } from "@/services/mediaService";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useSearch } from "@tanstack/react-router";

const getInitialsAvatar = (name: string, category: string) => {
  const initials = (name || "Beneficiary")
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "IWF";

  let c1 = "#059669";
  let c2 = "#10b981";
  switch (category?.toLowerCase()) {
    case "education": c1 = "#059669"; c2 = "#10b981"; break;
    case "women empowerment": c1 = "#db2777"; c2 = "#f43f5e"; break;
    case "livelihood": c1 = "#d97706"; c2 = "#f59e0b"; break;
    case "healthcare": c1 = "#2563eb"; c2 = "#3b82f6"; break;
    case "critical patients": c1 = "#be123c"; c2 = "#e11d48"; break;
    case "agriculture": c1 = "#65a30d"; c2 = "#84cc16"; break;
    default: c1 = "#ea580c"; c2 = "#f97316"; break;
  }

  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200' viewBox='0 0 320 200'>
    <defs>
      <linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='${c1}' />
        <stop offset='100%' stop-color='${c2}' />
      </linearGradient>
    </defs>
    <rect width='320' height='200' fill='url(#g)' />
    <circle cx='160' cy='100' r='52' fill='rgba(255,255,255,0.18)' />
    <text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' fill='#ffffff' font-family='system-ui, -apple-system, sans-serif' font-size='42' font-weight='800' letter-spacing='2'>${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export function SuccessStoriesPage() {
  const { category: categoryParam } = useSearch({ strict: false }) as { category?: string };
  const initialCategory =
    categoryParam && SUCCESS_STORIES_DATA.categories.includes(categoryParam) ? categoryParam : "All Stories";
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  useEffect(() => {
    setSelectedCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeStory, setActiveStory] = useState<SuccessStoryItem | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const video = useMedia().getVideo("video-doc-2");
  // The same impact figures as every other page (CMS > Outcomes & Impact); stories are counted from the database.
  const { impactStats, liveCounts } = useSiteSettings();
  const statsRibbon = [
    { value: impactStats?.livesTouched, label: "Lives Impacted", desc: "Through our community initiatives" },
    { value: liveCounts.stories ? String(liveCounts.stories) : "", label: "Inspiring Stories", desc: "Of transformation and new beginnings" },
    { value: impactStats?.villagesReached, label: "Villages Reached", desc: "Creating sustainable and lasting change" },
    { value: impactStats?.yearsOfImpact, label: "Years of Impact", desc: "Dedicated to building stronger communities" },
  ].filter((s) => s.value);

  const [stories, setStories] = useState<SuccessStoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    fetchSuccessStories({
      page,
      limit: 6,
      category: selectedCategory,
      search: searchQuery || undefined,
    }).then((res) => {
      if (!cancelled && res.success && res.data) {
        setStories(res.data);
        setTotalPages(res.pagination?.pages || 1);
        setTotalCount(res.pagination?.total || 0);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [page, selectedCategory, searchQuery]);

  // Real story counts per impact area (falls back to the bundled figures).
  const [areaCounts, setAreaCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchSuccessStories({ limit: 100 }).then((res) => {
      if (cancelled || !res?.success || !res.data?.length) return;
      const counts: Record<string, number> = {};
      for (const st of res.data) counts[st.category] = (counts[st.category] ?? 0) + 1;
      setAreaCounts(counts);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const storiesByArea = areaCounts
    ? SUCCESS_STORIES_DATA.categories
        .filter((c) => c !== "All Stories" && areaCounts[c])
        .map((area) => ({
          area,
          count: `${areaCounts[area]} ${areaCounts[area] === 1 ? "Story" : "Stories"}`,
        }))
    : []; // counted from published stories only

  return (
    <MediaLayout>
      <div className="bg-slate-50 min-h-screen text-slate-800">
      {/* 1. Hero Section */}
      <MediaSubpageHero
        badge={SUCCESS_STORIES_DATA.hero.badge}
        title={SUCCESS_STORIES_DATA.hero.title}
        description={SUCCESS_STORIES_DATA.hero.description}
        subtext={`🌟 ${SUCCESS_STORIES_DATA.hero.tagline}`}
        breadcrumb={[{ label: "Media & Updates", href: "/media" }, { label: "Success Stories" }]}
        image={SUCCESS_STORIES_DATA.hero.image}
        imageAlt="Islah Success Stories"
        rightOverlay={video && (
          <button
            onClick={() => setVideoOpen(true)}
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-md text-white text-xs font-bold transition border border-white/20 cursor-pointer shadow-lg"
          >
            <div className="w-8 h-8 rounded-full bg-brand-orange flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-white ms-0.5" />
            </div>
            <div className="text-start">
              <div className="text-[13px] text-sky-300 uppercase tracking-wider">Watch Our Story</div>
              <div className="text-xs font-semibold">See how we change lives</div>
            </div>
          </button>
        )}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
        {/* 2. Four Stats Ribbon */}
        {statsRibbon.length > 0 && <section aria-label="Stories Impact Metrics">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {statsRibbon.map((stat, idx) => (
              <div
                key={idx}
                className="bg-white rounded-2xl p-6 text-center shadow-sm border border-slate-200 hover:shadow-md transition group"
              >
                <div className="text-3xl font-black text-emerald-800 group-hover:text-emerald-600 transition">
                  {stat.value}
                </div>
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wider mt-1">
                  {stat.label}
                </div>
                <div className="text-xs text-slate-500 mt-1">{stat.desc}</div>
              </div>
            ))}
          </div>
        </section>}

        {/* 3. Filter Bar & Search */}
        <section className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto w-full pb-2 lg:pb-0 scrollbar-none">
              {SUCCESS_STORIES_DATA.categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-emerald-800 text-white shadow-sm"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search stories..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full ps-10 pe-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
              />
            </div>
          </div>
        </section>

        {/* 4. Stories Grid + Right Sidebar */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Story Cards (8 cols) */}
          <div className="lg:col-span-8">
            {loading ? (
              <div className="bg-white rounded-2xl p-16 text-center border border-slate-200 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                <p className="text-xs text-slate-500 font-medium">Loading inspirational journeys...</p>
              </div>
            ) : stories.length === 0 ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
                <p className="text-sm font-semibold text-slate-500">
                  No stories found matching your filter.
                </p>
                <button
                  onClick={() => {
                    setSelectedCategory("All Stories");
                    setSearchQuery("");
                    setPage(1);
                  }}
                  className="mt-3 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {stories.map((story) => (
                    <div
                      key={story.id}
                      className="bg-white rounded-2xl overflow-hidden shadow-sm border border-slate-200 hover:shadow-md transition flex flex-col group"
                    >
                      <div className="relative h-48 w-full overflow-hidden bg-slate-100 flex items-center justify-center">
                        <img loading="lazy"
                          src={story.image || getInitialsAvatar(story.personName, story.category)}
                          alt={story.title}
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.onerror = null;
                            target.src = getInitialsAvatar(story.personName, story.category);
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                        <div className="absolute top-3 start-3">
                          <span className="px-2.5 py-1 rounded-md text-[12px] font-bold uppercase tracking-wider bg-black/60 text-white backdrop-blur-sm">
                            {story.category}
                          </span>
                        </div>
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 group-hover:text-emerald-700 transition">
                            {story.title}
                          </h3>
                          <div className="text-[13px] font-semibold text-emerald-700 mt-1">
                            {story.personName} • {story.village}
                          </div>
                          <p className="text-sm text-slate-600 mt-2.5 leading-relaxed line-clamp-3">
                            {story.excerpt}
                          </p>
                          {story.quote && (
                            <figure className="mt-3 rounded-xl bg-emerald-50/70 border-s-4 border-emerald-600 px-3.5 py-2.5">
                              <Quote className="w-3.5 h-3.5 text-emerald-600 mb-1" />
                              <blockquote className="text-sm italic text-emerald-950 leading-relaxed line-clamp-4">
                                “{story.quote}”
                              </blockquote>
                              <figcaption className="text-[13px] font-semibold text-emerald-800 mt-1.5">
                                — {story.quoteBy || story.personName}
                              </figcaption>
                            </figure>
                          )}
                        </div>

                        <div className="pt-4 mt-3 border-t border-slate-100">
                          <button
                            onClick={() => setActiveStory(story)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 transition cursor-pointer"
                          >
                            <span>Read More</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-6 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      ← Previous
                    </button>
                    <span className="text-xs font-mono text-slate-500 px-2">
                      Page {page} of {totalPages} ({totalCount} stories)
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      Next →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Sidebar (4 cols) */}
          <div className="lg:col-span-4 space-y-6">
            {/* Quote Card */}
            <div className="bg-gradient-to-br from-[#063319] to-[#0b4d26] text-white rounded-2xl p-6 shadow-md border border-emerald-800 relative overflow-hidden">
              <Quote className="w-8 h-8 text-emerald-400/30 absolute top-4 end-4" />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 mb-3">
                <Sparkles className="w-3 h-3 text-emerald-400" />
                <span>{SUCCESS_STORIES_DATA.sidebarQuote.title}</span>
              </div>
              <p className="text-sm font-semibold italic text-emerald-50 leading-relaxed">
                "{SUCCESS_STORIES_DATA.sidebarQuote.text}"
              </p>
              <p className="text-xs font-bold text-emerald-300 mt-4">
                — {SUCCESS_STORIES_DATA.sidebarQuote.author}
              </p>
            </div>

            {/* Stories by Impact Area */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 pb-3 border-b border-slate-100">
                Stories by Impact Area
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {storiesByArea.map((item, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedCategory(item.area)}
                    className="py-3 flex items-center justify-between text-xs cursor-pointer hover:text-emerald-700 transition"
                  >
                    <span className="font-medium text-slate-700">{item.area}</span>
                    <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Action Strip */}
        <ActionStrip />
      </div>

      {/* Story Reader Modal */}
      <StoryModal story={activeStory} onClose={() => setActiveStory(null)} />

      {/* Video Modal */}
      <VideoModal
        video={videoOpen ? video : null}
        onClose={() => setVideoOpen(false)}
      />
      </div>
    </MediaLayout>
  );
}

export default SuccessStoriesPage;
