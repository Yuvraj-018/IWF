import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  Heart,
  Users,
  UserCheck,
  ClipboardList,
  FileText,
  Landmark,
  Coins,
  Wallet,
  Scale,
  PlusCircle,
  UserPlus,
  CheckSquare,
  FolderPlus,
  Receipt,
  Send,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronDown,
  Info,
  Calendar,
  Sparkles,
  Award,
  Globe,
  Briefcase,
  FileCheck2,
  HeartPulse,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { api } from "../services/api";
import DeltaBadge from "../components/common/DeltaBadge";
import { AllowedLink, Can } from "../components/common/Allowed";
import { pageAccess } from "../config/access";
import { financeApi } from "../services/financeApi";
import PeriodFilter, { defaultPeriod, type Period } from "../components/common/PeriodFilter";

const QUEUE_PAGES = ["/membership", "/volunteers", "/partners", "/careers/applications", "/cms/approvals", "/finance/expenses"].flatMap(pageAccess);
const QUICK_ACTIONS = ["finance.donation:create", "membership.member:create", "programme.initiative:create", "finance.expense:create", "cms.news:create", ...pageAccess("/applications")];

export default function DashboardOverview() {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const seesFinance = can("finance.dashboard:view");
  const seesInitiatives = can("programme.initiative:view");

  // Live Database stats & live finance data
  const [dbStats, setDbStats] = useState<any>(null);
  const [financeData, setFinanceData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [initiatives, setInitiatives] = useState<any[]>([]);
  // One period drives every figure and chart on this page that depends on dates.
  const [period, setPeriod] = useState<Period>(() => defaultPeriod());

  useEffect(() => {
    let alive = true;
    async function loadData() {
      setLoading(true);
      try {
        const [stats, fin, inits] = await Promise.all([
          api.getDashboardStats({ force: true, from: period.from, to: period.to }),
          // Staff without finance access still get everything else on this page.
          seesFinance
            ? financeApi.getFinancialDashboardOverview({ from: period.from, to: period.to, interval: period.interval }).catch(() => null)
            : null,
          seesInitiatives ? api.listInitiatives().catch(() => null) : null,
        ]);
        if (!alive) return;
        if (inits?.success && Array.isArray(inits.data)) setInitiatives(inits.data);
        if (stats) setDbStats(stats);
        if (fin?.success && fin.data) setFinanceData(fin.data);
      } catch (e) {
        console.error("Dashboard overview load error:", e);
      } finally {
        if (alive) setLoading(false);
      }
    }
    loadData();
    return () => {
      alive = false;
    };
  }, [period.from, period.to, period.interval, seesFinance, seesInitiatives]);

  // Programme progress: average reported progress of active initiatives, per work area.
  const SECTOR_NAMES: Record<string, string> = {
    EDU: "Education & Learning", HLT: "Healthcare & Well-being", WYE: "Women & Youth Empowerment",
    SLE: "Skills, Livelihoods & Entrepreneurship", SJL: "Social Justice & Legal Empowerment",
    AGR: "Agriculture & Rural Livelihoods", ENV: "Environment & Sustainable Development", HRR: "Humanitarian Relief & Rehabilitation",
  };
  const LEGACY: Record<string, string> = { WMN: "WYE", SKL: "SLE", JST: "SJL", RLF: "HRR" };
  const programmes = (() => {
    const active = initiatives.filter((i) => i.status === "Active");
    const groups = new Map<string, number[]>();
    for (const i of active) {
      const code = LEGACY[String(i.sectorCode || "").toUpperCase()] || String(i.sectorCode || "").toUpperCase();
      groups.set(code, [...(groups.get(code) || []), Number(i.progressPct) || 0]);
    }
    return {
      active: active.length,
      completed: initiatives.filter((i) => i.status === "Completed").length,
      bySector: [...groups.entries()]
        .map(([code, list]) => ({ code, name: SECTOR_NAMES[code] || code, count: list.length, avg: Math.round(list.reduce((a, b) => a + b, 0) / list.length) }))
        .sort((a, b) => b.count - a.count),
    };
  })();

  // Items waiting for a staff decision, counted by the backend per queue.
  const queue = {
    membership: 0, volunteers: 0, mentors: 0, partners: 0, sponsors: 0, careers: 0, content: 0, expenses: 0, patients: 0, total: 0,
    ...(dbStats?.approvalQueue || {}),
  } as Record<"membership" | "volunteers" | "mentors" | "partners" | "sponsors" | "careers" | "content" | "expenses" | "patients" | "total", number>;
  // Both kinds are counted in one row, which opens the list where someone is waiting.
  const volunteerList = queue.mentors && queue.mentors === queue.volunteers ? "/volunteers/mentor-applications" : "/volunteers/applications";
  const partnerList = queue.sponsors && queue.sponsors === queue.partners ? "/partners/sponsors-enquiries" : "/partners/enquiries";
  const net = Number(financeData?.monthlyFinancialSummary?.netBalance ?? 0);

  // 1. Donations and expenses per day / week / month of the selected period
  const donationOverviewData = (financeData?.donationTrends?.data || []).map((d: any) => ({
    month: d.label,
    donations: d.total || 0,
    expenses: d.expenses || 0,
  }));

  // 2. Live Donations by Category from DB
  const rawCategories = financeData?.donationsByCategory?.categories || [];
  const categoryData = rawCategories.filter((c: any) => c.amount > 0);
  const totalCategoryAmount = financeData?.donationsByCategory?.total ?? financeData?.kpis?.totalDonations?.amount ?? 0;

  // 3. Live Financial Trend from DB
  const financialTrendData = (financeData?.donationTrends?.data || []).map((d: any) => ({
    month: d.label,
    income: d.total || 0,
    expenses: d.expenses || 0,
  }));

  return (
    <div className="space-y-4 max-w-[1650px] mx-auto pb-12 font-sans select-none">
      {/* ═════════════════════════════════════════════════════════════
          1. HERO BANNER: Welcome to ISLAH Control Center
          ═════════════════════════════════════════════════════════════ */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#eff9f6] via-[#e6f4fb] to-[#dcf0f8] border border-[#cce6f5] p-4 md:p-6 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        {/* Left Side: Logo + Title + Taglines */}
        <div className="flex items-start md:items-center gap-3 md:gap-4 z-10 max-w-2xl">
          <div className="w-12 h-12 md:w-16 md:h-16 rounded-xl bg-white/90 border border-emerald-500/20 shadow-xs flex items-center justify-center p-2 shrink-0">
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
            <h1 className="text-lg md:text-2xl font-black leading-tight text-[#071527] tracking-tight">
              Welcome to ISLAH Control Center{user?.name ? `, ${user.name}` : ""}
            </h1>
            <p className="text-xs font-semibold text-slate-600">
              Empowering Communities • Creating Opportunities • Building a Better Tomorrow
            </p>
            <p className="text-xs text-slate-700 italic font-serif pt-0.5">
              &ldquo;Together we build stronger communities, create opportunities and bring lasting change.&rdquo;
            </p>
          </div>
        </div>

        {/* Right Side: Plant Artwork + Cursive "Small Actions Big Impact" */}
        <div className="relative z-10 hidden md:flex items-center gap-4 shrink-0 self-center pr-2">
          <div className="w-20 h-20 md:w-24 md:h-24 rounded-xl overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/hero_seedling.png"
              alt="Nurturing Growth"
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          </div>
          <div className="text-right font-serif">
            <p className="text-xl md:text-2xl italic font-black text-[#004724] tracking-tight leading-tight">
              Small Actions
            </p>
            <p className="text-xl md:text-2xl italic font-black text-[#004724] tracking-tight leading-tight">
              Big Impact
            </p>
          </div>
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          2. TOP KPI CARDS (6-CARD GRID)
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* Card 1: Total Donations */}
        <Can do="finance.dashboard:view">
          <AllowedLink to="/finance/transactions" className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-orange-50 text-[#f97316] border border-orange-200/50 flex items-center justify-center shrink-0">
                <Heart className="w-4 h-4 fill-[#f97316]" />
              </div>
              <span className="text-xs font-semibold text-slate-600">Total Donations</span>
            </div>
            <div className="mt-3">
              <h3 className="text-xl font-black text-slate-900 tracking-tight">{financeData?.kpis?.totalDonations?.formatted || "₹ 0"}</h3>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-slate-400">{period.label} vs previous</span>
                <DeltaBadge delta={financeData?.kpis?.totalDonationsDelta} size="sm" />
              </div>
            </div>
          </AllowedLink>
        </Can>

        {/* Card 2: Active Members */}
        <AllowedLink to="/membership" className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/50 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-slate-600">Members</span>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-black text-slate-900 tracking-tight">{Number(dbStats?.totalMembers || 0).toLocaleString("en-IN")}</h3>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] text-slate-400">
                {dbStats?.period ? `+${dbStats.period.members} in period · ` : ""}{Number(queue.membership)} pending
              </span>
            </div>
          </div>
        </AllowedLink>

        {/* Card 3: Active Volunteers */}
        <AllowedLink to="/volunteers/applications" className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 border border-purple-200/50 flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-slate-600">Volunteers &amp; Mentors</span>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-black text-slate-900 tracking-tight">{Number(dbStats?.volunteersOnRecord ?? dbStats?.pendingVolunteers ?? 0).toLocaleString("en-IN")}</h3>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] text-slate-400">
                {dbStats?.period ? `+${dbStats.period.volunteers} applied in period` : "Volunteer applications not archived"}
              </span>
            </div>
          </div>
        </AllowedLink>

        {/* Card 4: Ongoing Programmes */}
        <AllowedLink to="/programmes/initiatives" className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/50 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <span className="text-xs font-semibold text-slate-600">Ongoing Programmes</span>
          </div>
          <div className="mt-3">
            <h3 className="text-xl font-black text-slate-900 tracking-tight">{programmes.active}</h3>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] font-medium text-slate-400">{programmes.completed} completed</span>
            </div>
          </div>
        </AllowedLink>

        {/* Card 5: Pending Approvals */}
        <Can do={QUEUE_PAGES}>
          <a href="#pending-approvals" onClick={(e) => { e.preventDefault(); document.getElementById("pending-approvals")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 border border-rose-200/50 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-slate-600">Pending Approvals</span>
            </div>
            <div className="mt-3">
              <h3 className="text-xl font-black text-slate-900 tracking-tight">{queue.total}</h3>
              <div className="flex items-center justify-between mt-1">
                <span className={`text-[11px] font-bold ${queue.total ? "text-rose-600" : "text-slate-400"}`}>
                  {queue.total ? "Waiting for review · see list below" : "Nothing waiting"}
                </span>
              </div>
            </div>
          </a>
        </Can>

        {/* Card 6: Recorded income less spend (spec: never call this "available funds") */}
        <Can do="finance.dashboard:view">
          <AllowedLink to="/finance/reports" className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md hover:border-[#f97316]/50 cursor-pointer transition flex flex-col justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-600 border border-cyan-200/50 flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-slate-600">Income less Spend</span>
            </div>
            <div className="mt-3">
              <h3 className="text-xl font-black text-slate-900 tracking-tight">{financeData?.monthlyFinancialSummary?.formattedNetBalance || "₹ 0"}</h3>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] font-medium text-slate-500">Recorded this period · not a bank balance</span>
              </div>
            </div>
          </AllowedLink>
        </Can>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          3. MIDDLE ROW 1: (4 COLUMNS: 3 CHARTS + QUICK ACTIONS)
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Col 1: Donation Overview (4 cols on lg) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900">Donation Overview</h3>
              <PeriodFilter value={period} onChange={setPeriod} />
            </div>

            <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 mb-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                <span>Donations</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span>Expenses</span>
              </div>
            </div>

            <div className="h-[180px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={donationOverviewData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorDonations" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0d9488" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#0d9488" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val / 100000}L`}
                  />
                  <Tooltip
                    formatter={(value: any) => [`₹ ${Number(value).toLocaleString("en-IN")}`, ""]}
                    contentStyle={{ backgroundColor: "#071527", borderColor: "#1e3a5f", borderRadius: "8px", color: "#fff", fontSize: "11px" }}
                  />
                  <Area type="monotone" dataKey="donations" stroke="#0d9488" strokeWidth={2.5} fillOpacity={1} fill="url(#colorDonations)" />
                  <Area type="monotone" dataKey="expenses" stroke="#0284c7" strokeWidth={2} fillOpacity={1} fill="url(#colorExpenses)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Can>

        {/* Col 2: Financial Summary (3 cols on lg) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <h3 className="text-sm font-bold text-slate-900 pb-2">Financial Summary</h3>

            <div className="grid grid-cols-3 gap-2 text-center my-auto">
              {/* Total Income */}
              <AllowedLink to="/finance/transactions" className="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100 flex flex-col items-center justify-center hover:ring-2 hover:ring-[#f97316]/30 transition">
                <div className="w-7 h-7 rounded-md bg-emerald-600 text-white flex items-center justify-center mb-1.5 shadow-2xs">
                  <Coins className="w-3.5 h-3.5" />
                </div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Total Income</span>
                <p className="text-xs font-black text-slate-900 mt-0.5">{financeData?.monthlyFinancialSummary?.formattedIncome || "₹ 0"}</p>
                <span className="mt-0.5"><DeltaBadge delta={financeData?.monthlyFinancialSummary?.incomeDelta} size="sm" /></span>
              </AllowedLink>

              {/* Total Expenses */}
              <AllowedLink to="/finance/expenses" className="p-2.5 rounded-lg bg-rose-50/60 border border-rose-100 flex flex-col items-center justify-center hover:ring-2 hover:ring-[#f97316]/30 transition">
                <div className="w-7 h-7 rounded-md bg-rose-600 text-white flex items-center justify-center mb-1.5 shadow-2xs">
                  <Wallet className="w-3.5 h-3.5" />
                </div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Total Expenses</span>
                <p className="text-xs font-black text-slate-900 mt-0.5">{financeData?.monthlyFinancialSummary?.formattedExpenses || "₹ 0"}</p>
                <span className="mt-0.5"><DeltaBadge delta={financeData?.monthlyFinancialSummary?.expenseDelta} goodWhenUp={false} size="sm" /></span>
              </AllowedLink>

              {/* Net Balance */}
              <AllowedLink to="/finance/reports" className="p-2.5 rounded-lg bg-blue-50/60 border border-blue-100 flex flex-col items-center justify-center hover:ring-2 hover:ring-[#f97316]/30 transition">
                <div className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center mb-1.5 shadow-2xs">
                  <Scale className="w-3.5 h-3.5" />
                </div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Net Balance</span>
                <p className="text-xs font-black text-slate-900 mt-0.5">{financeData?.monthlyFinancialSummary?.formattedNetBalance || (financeData?.kpis?.totalDonations?.formatted || (dbStats?.totalDonations != null ? "₹ " + Number(dbStats.totalDonations).toLocaleString("en-IN") : "₹ 0"))}</p>
                <span className={`text-[10px] font-bold mt-0.5 ${net < 0 ? "text-rose-600" : "text-blue-600"}`}>{net < 0 ? "Deficit" : net > 0 ? "Surplus" : "Break-even"}</span>
              </AllowedLink>
            </div>

            <div className="mt-3 bg-blue-50/70 border border-blue-200/60 rounded-md p-2 flex items-center gap-1.5 text-[11px] text-blue-800 font-medium">
              <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">Figures cover {period.label.toLowerCase()} ({period.from} to {period.to})</span>
            </div>
          </div>
        </Can>

        {/* Col 3: Donations by Category (3 cols on lg) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900">Donations by Category</h3>
              <AllowedLink to="/finance/transactions" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            {categoryData.length === 0 ? (
              <p className="text-xs text-slate-400 text-center my-auto py-8">No donations recorded in {period.label.toLowerCase()}.</p>
            ) : (
            <div className="grid grid-cols-12 gap-2 items-center my-auto">
              {/* Donut Chart (6 cols) */}
              <div className="col-span-6 relative h-[140px] flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="percentage"
                      nameKey="name"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={2}
                      stroke="#ffffff"
                      strokeWidth={2}
                    >
                      {categoryData.map((entry: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  <span className="text-xs font-black text-slate-900 leading-tight">₹ {Number(totalCategoryAmount).toLocaleString("en-IN")}</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">Total</span>
                </div>
              </div>

              {/* Legend List (6 cols) */}
              <div className="col-span-6 space-y-1 text-xs text-slate-600">
                {categoryData.map((cat: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                      <span className="truncate text-slate-700">{cat.name}</span>
                    </div>
                    <span className="font-bold text-slate-900 ml-1">{cat.percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
            )}
          </div>
        </Can>

        {/* Col 4: Quick Actions (2 cols on lg) */}
        <Can do={QUICK_ACTIONS}>
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900">Quick Actions</h3>
              <AllowedLink to="/finance" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="grid grid-cols-2 gap-2 my-auto">
              {/* Add Donation */}
              <Can do="finance.donation:create">
                <AllowedLink
                  to="/finance"
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Heart className="w-3.5 h-3.5 fill-white" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Add Donation</span>
                </AllowedLink>
              </Can>

              {/* Add Member */}
              <Can do="membership.member:create">
                <AllowedLink
                  to="/membership"
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <UserPlus className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Add Member</span>
                </AllowedLink>
              </Can>

              {/* Review Applications */}
              <AllowedLink
                to="/applications"
                className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
              >
                <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                  <CheckSquare className="w-3.5 h-3.5" />
                </div>
                <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Review Apps</span>
              </AllowedLink>

              {/* Create Programme */}
              <Can do="programme.initiative:create">
                <AllowedLink
                  to="/programmes"
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <FolderPlus className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Create Prog</span>
                </AllowedLink>
              </Can>

              {/* Record Expense */}
              <Can do="finance.expense:create">
                <AllowedLink
                  to="/finance/expenses"
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Receipt className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Record Expense</span>
                </AllowedLink>
              </Can>

              {/* Publish Update */}
              <Can do="cms.news:create">
                <AllowedLink
                  to="/news"
                  className="p-2.5 rounded-xl bg-slate-50/70 hover:bg-orange-50/40 border border-slate-200 hover:border-[#f97316] text-left transition cursor-pointer flex flex-col items-start gap-1.5 group shadow-2xs"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#071527] group-hover:bg-[#f97316] text-white flex items-center justify-center transition shadow-2xs">
                    <Send className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[10px] font-bold text-[#071527] group-hover:text-[#ea580c] transition leading-tight">Publish Update</span>
                </AllowedLink>
              </Can>
            </div>
          </div>
        </Can>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          4. MIDDLE ROW 2: (4 COLUMNS: PENDING, PROGRAMMES, TREND, ACTIVITY)
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Col 1: Pending Approvals (3 cols) */}
        <Can do={QUEUE_PAGES}>
          <div id="pending-approvals" className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between scroll-mt-24">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Pending Approvals</h3>
              <AllowedLink to="/applications" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="space-y-2.5 my-2">
              {/* Item 1: Membership Applications */}
              <AllowedLink to="/membership/applications" className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">Membership Applications</span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.membership ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.membership}
                </span>
              </AllowedLink>

              {/* Item 2: Volunteer & Mentor Applications */}
              <AllowedLink to={volunteerList} className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-orange-50 text-orange-600 flex items-center justify-center">
                    <Heart className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">
                    Volunteer &amp; Mentor Applications
                    {queue.mentors > 0 && (
                      <span className="block text-[10px] font-medium text-slate-400">
                        {queue.volunteers - queue.mentors} volunteer · {queue.mentors} mentor
                      </span>
                    )}
                  </span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.volunteers ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.volunteers}
                </span>
              </AllowedLink>

              {/* Item 3: Partner & Sponsor Enquiries */}
              <AllowedLink to={partnerList} className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-teal-50 text-teal-600 flex items-center justify-center">
                    <Briefcase className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">
                    Partner &amp; Sponsor Enquiries
                    {queue.sponsors > 0 && (
                      <span className="block text-[10px] font-medium text-slate-400">
                        {queue.partners - queue.sponsors} partner · {queue.sponsors} sponsor
                      </span>
                    )}
                  </span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.partners ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.partners}
                </span>
              </AllowedLink>

              {/* Job applications from the Careers page */}
              <AllowedLink to="/careers/applications" className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <FileCheck2 className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">Career Applications</span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.careers ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.careers}
                </span>
              </AllowedLink>

              {/* Item 4: Content for Publication */}
              <AllowedLink to="/cms/approvals" className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">Content for Publication</span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.content ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.content}
                </span>
              </AllowedLink>

              {/* Item 5: Expense Approvals */}
              <AllowedLink to="/finance/expenses" className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center">
                    <Receipt className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">Expense Approvals</span>
                </div>
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs ${queue.expenses ? "bg-purple-600 text-white" : "bg-slate-100 text-slate-400"}`}>
                  {queue.expenses}
                </span>
              </AllowedLink>

              {/* Item 6: patient cases somebody asked to close */}
              {queue.patients > 0 && (
                <AllowedLink to="/programmes/patient-reports?tab=waiting" className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 transition">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-md bg-rose-50 text-rose-600 flex items-center justify-center">
                      <HeartPulse className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-semibold text-slate-700">Patient cases to close</span>
                  </div>
                  <span className="min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shadow-2xs bg-rose-600 text-white">{queue.patients}</span>
                </AllowedLink>
              )}
            </div>
          </div>
        </Can>

        {/* Col 2: Programmes & Impact (4 cols) */}
        <Can do="programme.initiative:view">
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Programmes &amp; Impact</h3>
              <AllowedLink to="/programmes/initiatives" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="space-y-2.5 my-2">
              {programmes.bySector.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No active initiatives yet. Progress appears here once programme updates are approved.</p>
              ) : (
                programmes.bySector.map((sec) => (
                  <AllowedLink key={sec.code} to={`/programmes/initiatives?sector=${sec.code}`} className="block space-y-1 rounded-md p-1 -m-1 hover:bg-slate-50">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{sec.name}</span>
                      <span className="font-bold text-slate-900">
                        {sec.avg}% <span className="font-normal text-slate-400">· {sec.count} active</span>
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div className="bg-teal-600 h-full rounded-full" style={{ width: `${sec.avg}%` }} />
                    </div>
                  </AllowedLink>
                ))
              )}
            </div>
          </div>
        </Can>

        {/* Col 3: Financial Trend (3 cols) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900">Financial Trend</h3>
              <PeriodFilter value={period} onChange={setPeriod} />
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold text-slate-600 mb-1">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-600" />
                <span>Income</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#071527]" />
                <span>Expenses</span>
              </div>
            </div>

            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financialTrendData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val / 100000}L`}
                  />
                  <Tooltip
                    formatter={(value: any) => [`₹ ${Number(value).toLocaleString("en-IN")}`, ""]}
                    contentStyle={{ backgroundColor: "#071527", borderColor: "#1e3a5f", borderRadius: "8px", color: "#fff", fontSize: "11px" }}
                  />
                  <Bar dataKey="income" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" fill="#071527" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Can>

        {/* Col 4: Recent Activity Timeline (2 cols) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Recent Activity</h3>
              <AllowedLink to="/finance/transactions" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="space-y-3.5 my-2">
              {(financeData?.recentActivity || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No recent activity recorded.</p>
              ) : (
                (financeData.recentActivity as any[]).slice(0, 5).map((act) => {
                  const Icon = act.icon === "heart" ? Heart : act.icon === "receipt" ? FileText : act.icon === "expense" ? Receipt : act.icon === "sync" ? Landmark : Wallet;
                  return (
                    <AllowedLink
                      key={act.id}
                      to={act.icon === "receipt" ? "/finance/receipts" : act.icon === "expense" ? "/finance/expenses" : act.icon === "sync" ? "/finance/reconciliation" : "/finance/transactions"}
                      className="flex items-start gap-2.5 rounded-md p-1 -m-1 hover:bg-slate-50"
                    >
                      <div className="w-6 h-6 rounded-md bg-orange-50 text-[#f97316] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-3 h-3" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 leading-tight">{act.title}</p>
                        <p className="text-[11px] text-slate-600 truncate">{act.subtitle}</p>
                        <p className="text-[10px] text-slate-400">{act.timeAgo}</p>
                      </div>
                    </AllowedLink>
                  );
                })
              )}
            </div>
          </div>
        </Can>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          5. BOTTOM ROW: RECENT DONATIONS & LIVE ANNOUNCEMENTS
          ═════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Col 1: Recent Verified Donations (7 cols) */}
        <Can do="finance.dashboard:view">
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Verified Donations</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">Live incoming transactions from payment gateway &amp; direct deposits</p>
              </div>
              <AllowedLink to="/finance/transactions" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="overflow-x-auto my-auto pt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2.5">Date</th>
                    <th className="py-2.5">Donor Name</th>
                    <th className="py-2.5">Amount</th>
                    <th className="py-2.5">Method</th>
                    <th className="py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {financeData?.recentTransactions && financeData.recentTransactions.length > 0 ? (
                    financeData.recentTransactions.slice(0, 6).map((tx: any) => (
                      <tr key={tx.id || tx.receiptNo} onClick={() => navigate("/finance/transactions")} className="hover:bg-slate-50/70 transition cursor-pointer">
                        <td className="py-2.5 text-slate-500 font-medium">{tx.date}</td>
                        <td className="py-2.5 font-bold text-slate-800">{tx.donorName}</td>
                        <td className="py-2.5 font-black text-slate-900 font-mono">{tx.formattedAmount || `₹${Number(tx.amount).toLocaleString('en-IN')}`}</td>
                        <td className="py-2.5 text-slate-600">{tx.paymentMethod}</td>
                        <td className="py-2.5 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            tx.status === "Success" || tx.status === "Completed"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}>
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 font-medium">
                        No recent donations recorded in database
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Can>

        {/* Col 2: Recent News & Events (5 cols) */}
        <Can do="cms.news:view">
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200/90 p-4.5 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Events &amp; News</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">Published bulletins &amp; activities</p>
              </div>
              <AllowedLink to="/news" className="text-xs font-bold text-[#f97316] hover:text-[#ea580c] flex items-center gap-0.5">
                <span>Manage</span>
                <ArrowRight className="w-3 h-3" />
              </AllowedLink>
            </div>

            <div className="space-y-2.5 my-auto pt-2">
              {dbStats?.recentNews && dbStats.recentNews.length > 0 ? (
                dbStats.recentNews.slice(0, 4).map((item: any, idx: number) => (
                  <div key={item._id || idx} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-orange-100 text-[#f97316] flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{item.title}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {item.category || "General"} • {item.date ? new Date(item.date).toLocaleDateString("en-IN") : "Recent"}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 ml-2">
                      Published
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-slate-400 text-xs">
                  <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="font-semibold text-slate-600">No events or news published</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Publish articles in the Website &amp; CMS manager.</p>
                </div>
              )}
            </div>
          </div>
        </Can>
      </div>
    </div>
  );
}
