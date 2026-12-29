import { useState, useEffect } from "react";
import { api } from "../../services/api";
import { financeApi } from "../../services/financeApi";
import { useAuth } from "../../context/AuthContext";
import { AllowedLink, Can } from "../../components/common/Allowed";
import { ANY_APPLICATION, DONOR_LIST, MEMBER_LIST, PARTNERS, VOLUNTEERS } from "../../config/access";
import {
  Users,
  Heart,
  UserCheck,
  HeartHandshake,
  FileText,
  ArrowRight,
  CheckCircle2,
  Calendar,
  Sparkles,
  ExternalLink,
  PlusCircle,
  CreditCard,
  RefreshCw,
  Search,
  UserPlus,
} from "lucide-react";
import PeriodFilter, { defaultPeriod, type Period } from "../../components/common/PeriodFilter";

const LIST_PAGES: Record<string, string> = {
  volunteer: "/volunteers/applications",
  mentor: "/volunteers/mentor-applications",
  partner: "/partners/enquiries",
  sponsor: "/partners/sponsors-enquiries",
  career: "/careers/applications",
};

export default function CommunityDashboard() {
  const { hasAny } = useAuth();
  const seesDonors = hasAny(DONOR_LIST);
  const seesVolunteers = hasAny(VOLUNTEERS);
  const seesPartners = hasAny(PARTNERS);
  const seesApplications = hasAny(ANY_APPLICATION);
  const [dbStats, setDbStats] = useState<any>(null);
  const [financeData, setFinanceData] = useState<any>(null);
  const [applications, setApplications] = useState<any[]>([]);
  const [appCounts, setAppCounts] = useState({ volunteersAndMentors: 0, pendingVolunteers: 0, partners: 0 });
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>(() => defaultPeriod("This month"));
  const [periodCounts, setPeriodCounts] = useState<any>(null);

  // "New in period" counts: one small request, re-run whenever the period changes.
  useEffect(() => {
    let alive = true;
    api
      .getDashboardStats({ force: true, from: period.from, to: period.to })
      .then((s) => alive && setPeriodCounts(s?.period || null))
      .catch(() => alive && setPeriodCounts(null));
    return () => {
      alive = false;
    };
  }, [period.from, period.to]);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        // Only the 8 latest applications are shown, and the tiles need counts: fetch exactly that
        // (this used to pull every application and up to 500 members on each visit).
        const totalOf = (r: any) => Number(r?.pagination?.total) || 0;
        const [stats, fin, appsRes, volunteers, mentors, pendingVolunteers, partners] = await Promise.all([
          api.getDashboardStats({ force: true }),
          // Donor count and lifetime total from the donor directory (one grouped, cached query).
          seesDonors ? financeApi.getDonors({ limit: 1 }).catch(() => null) : null,
          seesApplications ? api.listApplications({ page: 1, limit: 8 }, { force: true }) : null,
          seesVolunteers ? api.listApplications({ type: "volunteer", limit: 1 }, { force: true }) : null,
          seesVolunteers ? api.listApplications({ type: "mentor", limit: 1 }, { force: true }) : null,
          seesVolunteers ? api.listApplications({ type: "volunteer", status: "Pending", limit: 1 }, { force: true }) : null,
          seesPartners ? api.listApplications({ type: "partner", limit: 1 }, { force: true }) : null,
        ]);
        setAppCounts({
          volunteersAndMentors: totalOf(volunteers) + totalOf(mentors),
          pendingVolunteers: totalOf(pendingVolunteers),
          partners: totalOf(partners),
        });
        if (stats) setDbStats(stats);
        if (fin?.success) setFinanceData(fin.summary);
        if (appsRes?.success && Array.isArray(appsRes.data)) {
          setApplications(appsRes.data);
        }
      } catch (err) {
        console.error("CommunityDashboard load error:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [seesDonors, seesVolunteers, seesPartners, seesApplications]);

  return (
    <div className="space-y-5 max-w-[1650px] mx-auto pb-12 font-sans select-none">
      {/* ═════════════════════════════════════════════════════════════
          1. HERO HEADER: ISLAH Community & Directory Control Center
          ═════════════════════════════════════════════════════════════ */}
      <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 p-5 md:p-6 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-start md:items-center gap-4 z-10 max-w-2xl">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-[#071527] border border-[#0f3458] shadow-xs flex items-center justify-center p-2.5 shrink-0">
            <Users className="w-8 h-8 text-[#f97316]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-black text-[#071527] tracking-tight">
                Community &amp; Directory Operations
              </h1>
              <span className="text-[10px] font-bold bg-[#f97316]/10 text-[#ea580c] px-2.5 py-0.5 rounded-full border border-[#f97316]/20 uppercase">
                Central Registry
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-700 mt-0.5">
              Members • Donors • Volunteers • Mentors • Partners
            </p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-xl font-medium">
              Manage the foundation's official registries, review onboarding applications, issue membership cards, and oversee partner collaborations.
            </p>
          </div>
        </div>

        {/* Quick Top Actions */}
        <div className="flex items-center gap-3 self-stretch md:self-auto justify-end">
          <AllowedLink
            to="/membership"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-xl text-xs font-bold shadow-2xs transition"
          >
            <UserPlus className="w-4 h-4 text-emerald-600" />
            <span>Members</span>
          </AllowedLink>
          <AllowedLink
            to="/applications"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#f97316] hover:bg-[#ea580c] text-white rounded-xl text-xs font-bold shadow-2xs transition shadow-md"
          >
            <FileText className="w-4 h-4" />
            <span>Review Applications</span>
          </AllowedLink>
        </div>
      </div>

      {/* New records in the chosen period */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">New in this period</h3>
          <PeriodFilter value={period} onChange={setPeriod} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ["Members joined", periodCounts?.members, MEMBER_LIST],
            ["Donations received", periodCounts?.donations, ["finance.donation:view", "finance.dashboard:view"]],
            ["Volunteer & mentor applications", periodCounts?.volunteers, VOLUNTEERS],
            ["Partner & sponsor enquiries", periodCounts?.partners, PARTNERS],
            ["Contact enquiries", periodCounts?.contacts, ["cms.contact:view"]],
          ].filter(([, , needed]) => hasAny(needed as string[])).map(([label, value]) => (
            <div key={label as string} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <p className="text-xl font-black text-slate-900">{value ?? "—"}</p>
              <p className="text-[11px] text-slate-500 font-medium">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          2. 4 CORE DIRECTORY STAT CARDS (LIVE DATABASE NUMBERS)
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Member Directory */}
        <Can do={MEMBER_LIST}>
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between hover:border-[#f97316]/40 transition">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-400 font-mono uppercase tracking-wider">Directory #1</span>
            </div>
            <div className="mt-4">
              <span className="text-xs font-bold text-slate-500">Total Registered Members</span>
              <div className="text-3xl font-black text-slate-900 mt-1 tracking-tight">
                {dbStats?.totalMembers ? Number(dbStats.totalMembers).toLocaleString("en-IN") : "0"}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">Individual &amp; Life Members</p>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
              <AllowedLink
                to="/community/members"
                className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-1"
              >
                <span>Explore Members</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AllowedLink>
              <span className="text-[11px] text-slate-500 font-mono">
                {dbStats?.pendingMembership || 0} pending
              </span>
            </div>
          </div>
        </Can>

        {/* Card 2: Donor Directory */}
        <Can do={DONOR_LIST}>
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between hover:border-[#f97316]/40 transition">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
                <Heart className="w-5 h-5 fill-emerald-600" />
              </div>
              <span className="text-[11px] font-bold text-slate-400 font-mono uppercase tracking-wider">Directory #2</span>
            </div>
            <div className="mt-4">
              <span className="text-xs font-bold text-slate-500">Verified Donors</span>
              <div className="text-3xl font-black text-slate-900 mt-1 tracking-tight">
                {Number(financeData?.donors || 0).toLocaleString("en-IN")}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">Online &amp; Offline Contributors</p>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
              <AllowedLink
                to="/community/donors"
                className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-1"
              >
                <span>Explore Donors</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AllowedLink>
              <span className="text-[11px] text-slate-500 font-mono">
                ₹ {Number(financeData?.totalAmount || 0).toLocaleString("en-IN")} total
              </span>
            </div>
          </div>
        </Can>

        {/* Card 3: Volunteer & Mentor Directory */}
        <Can do={VOLUNTEERS}>
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between hover:border-[#f97316]/40 transition">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-400 font-mono uppercase tracking-wider">Directory #3</span>
            </div>
            <div className="mt-4">
              <span className="text-xs font-bold text-slate-500">Volunteers &amp; Mentors</span>
              <div className="text-3xl font-black text-slate-900 mt-1 tracking-tight">
                {Number(appCounts.volunteersAndMentors || 0).toLocaleString("en-IN")}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">Active Ground Changemakers</p>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
              <AllowedLink
                to="/community/volunteers"
                className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-1"
              >
                <span>Explore Volunteers</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AllowedLink>
              <span className="text-[11px] text-slate-500 font-mono">
                {appCounts.pendingVolunteers} pending
              </span>
            </div>
          </div>
        </Can>

        {/* Card 4: Partner & Sponsor Directory */}
        <Can do={PARTNERS}>
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between hover:border-[#f97316]/40 transition">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold text-slate-400 font-mono uppercase tracking-wider">Directory #4</span>
            </div>
            <div className="mt-4">
              <span className="text-xs font-bold text-slate-500">Partners &amp; Institutions</span>
              <div className="text-3xl font-black text-slate-900 mt-1 tracking-tight">
                {Number(appCounts.partners || 0).toLocaleString("en-IN")}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">CSR &amp; Civil Collaborations</p>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
              <AllowedLink
                to="/community/partners"
                className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-1"
              >
                <span>Explore Partners</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AllowedLink>
              <span className="text-[11px] text-slate-500 font-mono">
                Active Network
              </span>
            </div>
          </div>
        </Can>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          3. MAIN OPERATIONS WORKSPACE: RECENT APPLICATIONS + QUICK ACTIONS
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live Inbound Community Applications (8 Cols) */}
        <Can do={ANY_APPLICATION}>
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-4.5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Inbound Applications &amp; Registrations</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">Live volunteer, mentor, membership and career requests</p>
              </div>
              <AllowedLink
                to="/applications"
                className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-1"
              >
                <span>View All Applications</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AllowedLink>
            </div>

            <div className="divide-y divide-slate-100 overflow-x-auto">
              {applications.length === 0 ? (
                <div className="p-12 text-center text-slate-400">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2 opacity-80" />
                  <p className="font-bold text-slate-700 text-sm">No applications on file</p>
                  <p className="text-xs text-slate-500 mt-0.5">New applications submitted through the public website will appear here.</p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                      <th className="py-3 px-4">Applicant Name</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {applications.slice(0, 8).map((app: any) => (
                      <tr key={app._id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {app.fullName || "New Applicant"}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {app.type || "Membership"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {app.email || app.phone || "—"}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 font-medium">
                          {app.createdAt ? new Date(app.createdAt).toLocaleDateString("en-IN") : "Recent"}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            app.status === "Approved"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : app.status === "Archived"
                              ? "bg-slate-100 text-slate-600 border border-slate-200"
                              : app.status === "Rejected"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}>
                            {app.status || "Pending"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <AllowedLink
                            to={LIST_PAGES[app.type] || "/applications"}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-semibold transition"
                          >
                            Review
                          </AllowedLink>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </Can>

        {/* Right: Administrative Quick Actions & Shortcuts (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Administrative Operations</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Quick access to manage community rosters</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <AllowedLink
                to="/membership"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <UserPlus className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Add Member</span>
                <span className="text-[10px] text-slate-400">Register new record</span>
              </AllowedLink>

              <AllowedLink
                to="/volunteers"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <UserCheck className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Add Volunteer</span>
                <span className="text-[10px] text-slate-400">Onboard activist</span>
              </AllowedLink>

              <AllowedLink
                to="/partners"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <HeartHandshake className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Add Partner</span>
                <span className="text-[10px] text-slate-400">Institutional MoU</span>
              </AllowedLink>

              <AllowedLink
                to="/membership/cards"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <CreditCard className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Member Cards</span>
                <span className="text-[10px] text-slate-400">Issue official IDs</span>
              </AllowedLink>

              <AllowedLink
                to="/membership/renewals"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Renewals</span>
                <span className="text-[10px] text-slate-400">Track expirations</span>
              </AllowedLink>

              <AllowedLink
                to="/community/donors"
                className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50/50 border border-slate-200 hover:border-[#f97316] transition flex flex-col items-start gap-1 group shadow-2xs"
              >
                <div className="w-8 h-8 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <Heart className="w-4 h-4 fill-white" />
                </div>
                <span className="text-xs font-bold text-slate-800 group-hover:text-[#ea580c] transition mt-1">Donors</span>
                <span className="text-[10px] text-slate-400">View contributions</span>
              </AllowedLink>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
