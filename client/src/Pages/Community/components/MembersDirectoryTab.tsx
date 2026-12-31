import { useState, useMemo } from "react";
import {
  Search,
  Users,
  MapPin,
  ArrowRight,
  RotateCcw,
  User,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Check,
  RefreshCw,
} from "lucide-react";
import { useCommunityDirectory } from "../useCommunityDirectory";
import { DirectoryNotice, PersonCard, PersonDetails, matchesSearch } from "./PersonCard";
import type { CommunityPerson } from "@/services/communityService";
import { Link } from "@tanstack/react-router";
import type { RoleType } from "@/components/forms/RoleFormModal";
import type { CommunityTab } from "./CommunitySelectiveBar";
import { CommunityDirectorySubNav } from "./CommunityDirectorySubNav";

import landscapeImg from "@/assets/community/landscape-village.jpg";

interface MembersDirectoryTabProps {
  onSwitchTab?: (tab: CommunityTab) => void;
  onOpenRoleModal?: (role: RoleType) => void;
}

export function MembersDirectoryTab({
  onSwitchTab,
  onOpenRoleModal,
}: MembersDirectoryTabProps) {
  const { people, loading, failed } = useCommunityDirectory();
  const allMembers = useMemo(() => people.filter((p) => p.roles.includes("member")), [people]);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>("All Locations");
  const [sortBy, setSortBy] = useState<"latest" | "name_asc" | "id">("latest");
  const [selectedMember, setSelectedMember] = useState<CommunityPerson | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 9;

  // Toggle Category Checkbox
  const toggleCategory = (cat: string) => {
    setCurrentPage(1);
    if (cat === "All") {
      setSelectedCategories([]);
      return;
    }
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const locations = useMemo(
    () => ["All Locations", ...[...new Set(allMembers.map((m) => m.location || "").filter(Boolean))].sort()],
    [allMembers],
  );

  const filteredMembers = useMemo(() => {
    const result = allMembers.filter(
      (m) =>
        matchesSearch(m, searchQuery) &&
        (!selectedCategories.length || selectedCategories.includes(m.member?.category || "")) &&
        (selectedLocation === "All Locations" || m.location === selectedLocation),
    );
    // The list arrives newest first.
    if (sortBy === "name_asc") result.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === "id")
      result.sort((a, b) => (a.member?.memberNo || "~").localeCompare(b.member?.memberNo || "~"));
    return result;
  }, [allMembers, searchQuery, selectedCategories, selectedLocation, sortBy]);

  const totalPages = Math.ceil(filteredMembers.length / pageSize) || 1;
  const paginatedMembers = filteredMembers.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedCategories([]);
    setSelectedLocation("All Locations");
    setSortBy("latest");
    setCurrentPage(1);
  };

  return (
    <div className="w-full bg-[#f8fafc] pb-16">
      {/* ── Sub-Nav Directory Pill Switcher ── */}
      {onSwitchTab && (
        <CommunityDirectorySubNav
          activeTab="members"
          onSwitchTab={onSwitchTab}
        />
      )}

      {/* ── Main Two-Column Directory Body ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ══════════════════════════════════════════════════════════
              LEFT SIDEBAR: Filter Members (Soft Light-Blue Themed)
             ══════════════════════════════════════════════════════════ */}
          <aside className="lg:col-span-4 xl:col-span-3 space-y-6">
            <div className="bg-[#f0f6fc] rounded-2xl p-5 border border-[#cfe1f3] shadow-xs space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#cfe1f3]/80">
                <h3 className="text-base font-extrabold text-[#0B2238] tracking-tight flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#1c558c]" />
                  <span>Filter Members</span>
                </h3>
                <span className="text-xs font-bold text-[#1c558c] bg-white px-2.5 py-0.5 rounded-full border border-[#cfe1f3]">
                  {filteredMembers.length} Found
                </span>
              </div>

              {/* Sidebar Search Input */}
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by name, member ID..."
                  className="w-full ps-3.5 pe-9 py-2 bg-white text-xs rounded-xl border border-[#cfe1f3] hover:border-[#1c558c]/60 focus:outline-none focus:ring-2 focus:ring-[#1c558c]/20 focus:border-[#1c558c] transition text-slate-800"
                />
                <Search className="w-4 h-4 text-slate-400 absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* Membership Category */}
              <div>
                <label className="block text-xs font-bold text-[#0B2238] uppercase tracking-wider mb-2.5">
                  Membership Category
                </label>
                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 text-slate-700 cursor-pointer select-none hover:text-[#071527]">
                    <input
                      type="checkbox"
                      checked={selectedCategories.length === 0}
                      onChange={() => toggleCategory("All")}
                      className="rounded text-[#071527] focus:ring-[#071527] w-4 h-4"
                    />
                    <span className="font-bold text-slate-900">All Categories</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-slate-600 hover:text-slate-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes("Blue")}
                      onChange={() => toggleCategory("Blue")}
                      className="rounded text-blue-600 focus:ring-[#2563eb] w-4 h-4"
                    />
                    <span>Blue Card (Community Member)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-slate-600 hover:text-slate-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes("Yellow")}
                      onChange={() => toggleCategory("Yellow")}
                      className="rounded text-amber-600 focus:ring-[#d97706] w-4 h-4"
                    />
                    <span>Yellow Card (Contributing Member)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-slate-600 hover:text-slate-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes("Green")}
                      onChange={() => toggleCategory("Green")}
                      className="rounded text-emerald-600 focus:ring-[#059669] w-4 h-4"
                    />
                    <span>Green Card (Patron Member)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-slate-600 hover:text-slate-900 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes("Orange")}
                      onChange={() => toggleCategory("Orange")}
                      className="rounded text-brand-orange focus:ring-[#ea580c] w-4 h-4"
                    />
                    <span>Orange Card (Organisation)</span>
                  </label>
                </div>
              </div>

              {/* Location Dropdown */}
              <div>
                <label className="block text-xs font-bold text-[#0B2238] uppercase tracking-wider mb-1.5">
                  Location
                </label>
                <select
                  value={selectedLocation}
                  onChange={(e) => {
                    setSelectedLocation(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-2 bg-white text-xs rounded-xl border border-[#cfe1f3] hover:border-[#1c558c]/60 focus:outline-none focus:ring-2 focus:ring-[#1c558c]/20 focus:border-[#1c558c] text-slate-800"
                >
                  {locations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reset Filters */}
              <button
                onClick={resetFilters}
                className="w-full py-2.5 px-3 rounded-xl border border-[#cfe1f3] bg-white hover:bg-[#e4effa] text-xs font-bold text-[#071527] flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer shadow-2xs hover:shadow-xs hover:border-[#1c558c]/40"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#1c558c]" />
                <span>Reset Filters</span>
              </button>
            </div>

            {/* Member Portal Callout Box */}
            <div className="bg-[#f0f6fc] border border-[#cfe1f3] rounded-2xl p-5 text-center shadow-xs">
              <div className="w-12 h-12 rounded-full bg-[#071527] text-white flex items-center justify-center mx-auto mb-3 shadow-xs">
                <Users className="w-6 h-6 text-white" />
              </div>
              <h4 className="text-base font-extrabold text-[#0B2238]">
                Are you a member?
              </h4>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Check your membership status, renew your plan and download your member card.
              </p>

              <div className="space-y-2 pt-4">
                <a
                  href="/my-account?tab=card"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#071527] hover:bg-[#122e54] text-white text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <span>Check Membership Status</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
                <a
                  href="/my-account?tab=card"
                  className="w-full py-2 px-4 rounded-xl bg-white hover:bg-orange-50 border border-brand-orange text-brand-orange text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Renew Membership</span>
                </a>
              </div>
            </div>
          </aside>

          {/* ══════════════════════════════════════════════════════════
              RIGHT MAIN AREA: Search & Sort Bar, 9-Cards Grid, Pagination
             ══════════════════════════════════════════════════════════ */}
          <main className="lg:col-span-8 xl:col-span-9 space-y-6">
            {/* Search, Sort & Counter Bar (Soft Blue Tint) */}
            <div className="bg-[#f0f6fc] rounded-2xl p-4 border border-[#cfe1f3] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search members by name, ID or keyword..."
                  className="w-full ps-3.5 pe-9 py-2 bg-white text-xs sm:text-sm rounded-xl border border-[#cfe1f3] hover:border-[#1c558c]/60 focus:outline-none focus:ring-2 focus:ring-[#1c558c]/20 focus:border-[#1c558c] transition text-slate-800"
                />
                <Search className="w-4 h-4 text-slate-400 absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-slate-500 font-semibold whitespace-nowrap">
                  Sort by:
                </span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="px-3 py-2 bg-white text-xs rounded-xl border border-[#cfe1f3] hover:border-[#1c558c]/60 focus:outline-none focus:ring-2 focus:ring-[#1c558c]/20 focus:border-[#1c558c] text-slate-800"
                >
                  <option value="latest">Latest</option>
                  <option value="name_asc">Name (A-Z)</option>
                  <option value="id">Member ID</option>
                </select>
              </div>
            </div>

            {/* Showing Count */}
            <div className="flex items-center justify-between px-1">
              <p className="text-xs text-slate-500 font-medium">
                Showing{" "}
                <span className="font-bold text-[#0B2238]">
                  {filteredMembers.length === 0
                    ? "0"
                    : `${(currentPage - 1) * pageSize + 1} – ${Math.min(
                        currentPage * pageSize,
                        filteredMembers.length
                      )}`}
                </span>{" "}
                of{" "}
                <span className="font-bold text-[#0B2238]">
                  {filteredMembers.length}
                </span>{" "}
                members
              </p>
            </div>

            {paginatedMembers.length === 0 ? (
              <DirectoryNotice
                loading={loading}
                failed={failed}
                filtered={allMembers.length > 0}
                empty="No member has chosen to be listed yet."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {paginatedMembers.map((member) => (
                  <PersonCard key={member.id} person={member} onOpen={() => setSelectedMember(member)} />
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex justify-center items-center gap-2 pt-6">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className={`w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-700 transition ${
                    currentPage === 1
                      ? "opacity-30 cursor-not-allowed"
                      : "hover:bg-slate-100 cursor-pointer"
                  }`}
                  aria-label="Previous Page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {Array.from({ length: totalPages }).map((_, idx) => {
                  const p = idx + 1;
                  return (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p)}
                      className={`w-9 h-9 rounded-xl text-xs font-bold transition cursor-pointer ${
                        currentPage === p
                          ? "bg-[#071527] text-white shadow-xs"
                          : "border border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}

                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className={`w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-700 transition ${
                    currentPage === totalPages
                      ? "opacity-30 cursor-not-allowed"
                      : "hover:bg-slate-100 cursor-pointer"
                  }`}
                  aria-label="Next Page"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════
          BOTTOM PRE-FOOTER BANNER: "Be a Part of Something Bigger"
         ══════════════════════════════════════════════════════════ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-[#cfe1f3] shadow-sm bg-white">
          {/* Left: Landscape Village Image */}
          <div className="lg:col-span-4 h-52 sm:h-64 lg:h-auto relative overflow-hidden">
            <img loading="lazy"
              src={landscapeImg}
              alt="Rural village landscape"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent lg:hidden" />
          </div>

          {/* Center: Navy Dark Banner */}
          <div className="lg:col-span-5 bg-[#071527] p-6 sm:p-8 flex flex-col justify-between text-white relative">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#f59e0b]">
                JOIN ISLAH COMMUNITY
              </span>
              <h3 className="text-xl sm:text-2xl font-black mt-1 leading-snug">
                Be a Part of Something Bigger.
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Partner, support, collaborate or contribute — together we can build stronger, more inclusive and sustainable communities.
              </p>
            </div>

            <div className="pt-6">
              <button
                onClick={() => onSwitchTab?.("overview")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/25 hover:bg-white/10 text-white text-xs font-bold transition-all duration-200 hover:scale-[1.02] cursor-pointer"
              >
                <span>Explore Ways to Join</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: Become a Member Box */}
          <div className="lg:col-span-3 bg-[#f0f6fc] p-6 sm:p-8 flex flex-col justify-between border-t lg:border-t-0 lg:border-s border-[#cfe1f3]">
            <div>
              <div className="w-12 h-12 rounded-xl bg-white text-[#071527] flex items-center justify-center mb-4 shadow-2xs border border-[#cfe1f3]">
                <Users className="w-6 h-6 text-[#071527]" />
              </div>
              <h4 className="text-lg font-bold text-[#0B2238]">
                Become a Member
              </h4>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Join the ISLAH community and be part of a movement for lasting change.
              </p>
            </div>

            <div className="pt-5">
              <button
                onClick={() => onOpenRoleModal?.("member")}
                className="w-full py-2.5 px-4 rounded-xl bg-[#071527] hover:bg-[#122e54] text-white text-xs font-bold transition-all duration-200 hover:-translate-y-0.5 flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <span>Apply for Membership</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Profile Detail Modal */}
      {selectedMember && <PersonDetails person={selectedMember} onClose={() => setSelectedMember(null)} />}

      {/* Verification Modal */}
    </div>
  );
}
