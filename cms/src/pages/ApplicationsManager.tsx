import { useState, useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { ANY_APPLICATION, APPLICATION_ACCESS, TAX_80G, reviewAccess } from "../config/access";
import {
  Download,
  Loader2,
  Mail,
  Phone,
  Calendar,
  RefreshCw,
  FileCheck,
  MessageSquare,
  ShieldAlert,
  ExternalLink,
  Receipt,
  User,
  CreditCard,
  Archive,
  ArchiveRestore,
  Inbox,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import Pagination from "../components/common/Pagination";
import EnglishTranslation from "../components/common/EnglishTranslation";
import { AllDetails, answerRows, staffFileLink } from "../components/common/FormAnswers";
import ApplicationFiles from "../components/applications/ApplicationFiles";
import ApplicationFilterBar from "../components/applications/ApplicationFilters";
import CareerReport from "../components/applications/CareerReport";
import Tax80GRegister from "../components/finance/Tax80GRegister";
import type { ApplicationFilters, ApplicationSummary, Pagination as PageMeta } from "../services/api";

const PAGE_SIZE = 20;
/** Tabs without the application filters above the list. */
const OTHER_LISTS = ["tax_exemption", "contact_inquiries", "archived"];

/** What the applicant chose on the form for the community page. It applies once they are approved. */
const LISTING: Record<string, string> = {
  public: "Show name on website",
  private: "Keep off website",
  anonymous: "Count without a name",
};

/** The rest of the form's answers: what the card above does not already show. */
function applicationRows(item: any): Array<[string, ReactNode]> {
  const f = item.formData || {};
  const areas = [...(item.selectedSectors || []), ...(item.subclassifications || [])].filter((v, i, all) => v && all.indexOf(v) === i);
  const rows: Array<[string, ReactNode]> = areas.length ? [["Work areas", areas.join(", ")]] : [];
  const shown = ["fullName", "name", "email", "phone", "city", "state", "recognition", "position", "sectors", "preferredSector", "logoFile"];
  if (item.type === "career") shown.push("qualification", "experience");
  if (f.preferredSector) rows.push(["Preferred work area", String(f.preferredSector)]);
  if (f.sectors?.otherText) rows.push(["Other work area", String(f.sectors.otherText)]);
  rows.push(...answerRows(f, shown).filter(([, v]) => v !== item.message && v !== item.organization));
  if (f.profilePhotoUrl) {
    rows.push(["Profile photo", <img key="photo" src={f.profilePhotoUrl} alt={item.fullName} className="mt-1 w-16 h-16 rounded-xl object-cover border border-slate-200" />]);
  }
  return rows;
}

/**
 * All applications and enquiries, one tab per kind.
 * With `careersOnly` it is the "Applications Received" section of the Careers page: job applications with a
 * report by position, and nothing else.
 */
export default function ApplicationsManager({ initialTab, careersOnly }: { initialTab?: string; careersOnly?: boolean } = {}) {
  const { can, hasAny } = useAuth();
  const canReview = (type: string) => hasAny(reviewAccess(type));
  const seesContacts = can("cms.contact:view");
  const seesApplications = hasAny(ANY_APPLICATION);
  const canEditContacts = can("cms.contact:edit");
  const mayOpenTab = (tab: string) =>
    tab === "all" ? seesApplications
    : tab === "contact_inquiries" ? seesContacts
    : tab === "tax_exemption" ? hasAny(TAX_80G)
    : tab === "archived" ? seesApplications || seesContacts
    : hasAny(APPLICATION_ACCESS[tab] || ["membership.application:view"]);
  // Links from the top bar name the tab (?tab=) and the one record to show (&open=).
  const location = useLocation();
  const link = new URLSearchParams(location.search);
  const linkedRecord = link.get("open") || "";
  const linkedTab = () => {
    if (careersOnly) return "career";
    const asked = initialTab || link.get("tab") || "";
    return asked && mayOpenTab(asked) ? asked : ["all", "contact_inquiries", "tax_exemption"].find(mayOpenTab) || "all";
  };
  const linkedFilters = (tab: string): ApplicationFilters =>
    linkedRecord && !OTHER_LISTS.includes(tab) ? { search: linkedRecord } : {};
  const [filters, setFilters] = useState<ApplicationFilters>(() => linkedFilters(linkedTab()));
  const [summary, setSummary] = useState<ApplicationSummary | null>(null);
  const [apps, setApps] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTabState] = useState(linkedTab);

  // Every click on a link counts, also one to the page that is already open.
  const openedLink = useRef(location.key);
  const [followed, setFollowed] = useState(0); // starts the filter bar afresh, with the link's own search
  useEffect(() => {
    if (openedLink.current === location.key) return;
    openedLink.current = location.key;
    const tab = linkedTab();
    setActiveTab(tab);
    if (linkedRecord) setFilters(linkedFilters(tab));
    setFollowed((n) => n + 1);
  }, [location.key]);

  // Each tab is fetched one page at a time from the server. The archive tab shows two
  // independently paged lists (applications, contact enquiries), hence page2/meta2.
  const [page, setPage] = useState(1);
  const [page2, setPage2] = useState(1);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [meta2, setMeta2] = useState<PageMeta | null>(null);
  const [archivedAppsTotal, setArchivedAppsTotal] = useState(0);
  const [archivedContactsTotal, setArchivedContactsTotal] = useState(0);

  // Changing tab starts from page 1 of each list (batched with the tab change: one fetch).
  const setActiveTab = (tab: string) => {
    setActiveTabState(tab);
    setFilters((f) => (Object.keys(f).length ? {} : f)); // same object when empty, so nothing is fetched twice
    setPage(1);
    setPage2(1);
  };

  const changeFilters = (next: ApplicationFilters) => {
    setFilters(next);
    setPage(1);
  };

  const listType = activeTab === "all" ? undefined : activeTab;
  const loadSummary = async (force = false) => {
    if (OTHER_LISTS.includes(activeTab)) return;
    setSummary(await api.getApplicationSummary({ ...filters, status: undefined, type: listType }, { force }).catch(() => null));
  };

  const loadArchiveCounts = async (force = false) => {
    if (careersOnly) return;
    try {
      const [a, c] = await Promise.all([
        seesApplications ? api.listApplications({ archived: true, limit: 1 }, { force }) : null,
        seesContacts ? api.listContacts({ archived: true, limit: 1 }, { force }) : null,
      ]);
      setArchivedAppsTotal(a?.pagination?.total ?? 0);
      setArchivedContactsTotal(c?.pagination?.total ?? 0);
    } catch {
      /* counts are cosmetic */
    }
  };

  const loadData = async (force = false) => {
    setLoading(true);
    try {
      if (activeTab === "tax_exemption") {
        // Tax80GRegister loads its own list.
        setMeta(null);
      } else if (activeTab === "contact_inquiries") {
        const res = await api.listContacts({ page, limit: PAGE_SIZE, archived: false }, { force });
        if (res.success && res.data) {
          setContacts(res.data);
          setMeta(res.pagination || null);
        }
      } else if (activeTab === "archived") {
        const [appsRes, contactsRes] = await Promise.all([
          seesApplications ? api.listApplications({ archived: true, page, limit: PAGE_SIZE }, { force }) : null,
          seesContacts ? api.listContacts({ archived: true, page: page2, limit: PAGE_SIZE }, { force }) : null,
        ]);
        if (appsRes?.success && appsRes.data) {
          setApps(appsRes.data);
          setMeta(appsRes.pagination || null);
        }
        if (contactsRes?.success && contactsRes.data) {
          setContacts(contactsRes.data);
          setMeta2(contactsRes.pagination || null);
        }
      } else {
        const appsRes = await api.listApplications(
          { ...filters, type: listType, archived: filters.status ? undefined : false, page, limit: PAGE_SIZE },
          { force }
        );
        if (!appsRes.success) throw new Error(appsRes.message || "Failed to load applications");
        setApps(appsRes.data || []);
        setMeta(appsRes.pagination || null);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load submissions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // A record that has just come in is not in the saved list yet.
    loadData(Boolean(linkedRecord));
  }, [activeTab, page, page2, filters, linkedRecord]);

  useEffect(() => {
    if (linkedRecord && !loading) document.getElementById(`enquiry-${linkedRecord}`)?.scrollIntoView({ block: "center" });
  }, [linkedRecord, loading, activeTab]);

  useEffect(() => {
    loadSummary();
  }, [activeTab, filters]);

  useEffect(() => {
    loadArchiveCounts(false);
  }, []);

  const handleApplicationStatus = async (id: string, newStatus: string) => {
    try {
      const res = await api.updateApplicationStatus(id, newStatus);
      if (res.success) {
        if (newStatus === "Archived") {
          toast.success("Application archived and moved to Archive tab.");
        } else {
          toast.success(res.message || `Application updated to ${newStatus}`);
        }
        setApps(apps.map((a) => (a._id === id ? { ...a, status: newStatus } : a)));
        loadArchiveCounts(true);
        loadSummary(true);
      } else {
        toast.error(res.message || "Failed to update status");
      }
    } catch (err: any) {
      toast.error(err.message || "Update failed");
    }
  };

  const handleContactStatus = async (id: string, newStatus: string) => {
    try {
      const res = await api.updateContactStatus(id, newStatus);
      if (res.success) {
        if (newStatus === "Archived") {
          toast.success("Contact enquiry archived and moved to Archive tab.");
        } else {
          toast.success(`Contact marked as ${newStatus}`);
        }
        setContacts(contacts.map((c) => (c._id === id ? { ...c, status: newStatus } : c)));
        loadArchiveCounts(true);
      } else {
        toast.error(res.message || "Failed to update contact");
      }
    } catch (err: any) {
      toast.error(err.message || "Update failed");
    }
  };

  const CLOUDFLARE_PUBLIC_CDN = "https://pub-9df833ce82f4452db02dda1a3edca3d4.r2.dev";

  // Build universal document view / download link
  const getDocDownloadUrl = (fileUrlOrKey?: string, isPan: boolean = false) => {
    if (!fileUrlOrKey) return "#";
    // 1. If it's already an absolute URL (Cloudflare public edge CDN or external)
    if (fileUrlOrKey.startsWith("http://") || fileUrlOrKey.startsWith("https://")) {
      return fileUrlOrKey;
    }
    // Saved as private: only the backend can open it, whatever its name is.
    if (/^\/?api\/upload\/private\//.test(fileUrlOrKey)) return staffFileLink(fileUrlOrKey);
    const cleanKey = fileUrlOrKey.replace(/^\/?api\/upload\/private\//, "").replace(/^\/+/, "");

    // 2. If it's a PAN card or explicitly confidential, route via secure backend presigned URL
    if (isPan || cleanKey.toLowerCase().includes("pan")) {
      const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
      const token = localStorage.getItem("islah_admin_token");
      return `${API_BASE_URL}/upload/private?key=${encodeURIComponent(cleanKey)}&token=${token || ""}`;
    }

    // 3. For resumes, CVs, photos, and public files: serve directly from Cloudflare Public CDN!
    return `${CLOUDFLARE_PUBLIC_CDN}/${cleanKey}`;
  };

  // Active vs Archived sets
  const activeApps = filters.status === "Archived" ? apps : apps.filter((item) => item.status !== "Archived");
  const filtering = Object.values(filters).some(Boolean);
  const archivedApps = apps.filter((item) => item.status === "Archived");
  const activeContacts = contacts.filter((c) => c.status !== "Archived");
  const archivedContacts = contacts.filter((c) => c.status === "Archived");
  const totalArchivedCount = archivedAppsTotal + archivedContactsTotal;
  const pager = (m: PageMeta | null, onChange: (p: number) => void) =>
    m ? <Pagination page={m.page} pages={m.pages} total={m.total} limit={m.limit} onPageChange={onChange} /> : null;

  return (
    <div className={careersOnly ? "space-y-4" : "space-y-6 max-w-6xl"}>
      {!careersOnly && (<>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">Inbound Applications &amp; Forms Hub</h2>
          <p className="text-xs text-slate-500 mt-1">
            Review Volunteer, Career, Partner, Sponsor, Tax Exemption (80G), and Contact enquiries
          </p>
        </div>
        <div className="flex items-center gap-2">
          {totalArchivedCount > 0 && activeTab !== "archived" && (
            <button
              onClick={() => setActiveTab("archived")}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold border border-amber-200 transition cursor-pointer shadow-2xs"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>View Archive ({totalArchivedCount})</span>
            </button>
          )}
          <button
            onClick={() => {
              loadData(true);
              loadArchiveCounts(true);
              loadSummary(true);
            }}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 transition cursor-pointer disabled:opacity-50 shadow-2xs"
            title="Bypass cache and sync live"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-orange-500" : ""}`} />
            <span className="hidden sm:inline">Refresh Live</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {[
          { id: "all", label: "All Submissions" },
          { id: "volunteer", label: "Volunteers" },
          { id: "career", label: "Careers & Jobs" },
          { id: "partner", label: "Partners & CSR" },
          { id: "sponsor", label: "Sponsors" },
          { id: "mentor", label: "Mentors" },
          { id: "tax_exemption", label: "Tax Exemption (80G)", icon: Receipt, badgeColor: "text-amber-500" },
          { id: "contact_inquiries", label: "Contact Inquiries", icon: MessageSquare, badgeColor: "text-blue-500" },
          { id: "archived", label: "Archived", icon: Archive, badgeColor: "text-amber-600", count: totalArchivedCount },
        ].filter((t) => mayOpenTab(t.id)).map((t) => {
          const Icon = (t as any).icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                isActive
                  ? "bg-orange-500 text-white shadow-sm shadow-orange-500/25"
                  : "bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border border-transparent"
              }`}
            >
              {Icon && <Icon className={`w-3.5 h-3.5 ${isActive ? "text-white" : t.badgeColor || "text-slate-400"}`} />}
              <span>{t.label}</span>
              {t.count !== undefined && t.count > 0 && (
                <span
                  className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                    isActive ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800 border border-amber-300"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      </>)}

      {careersOnly && <CareerReport summary={summary} onPick={(pick) => changeFilters({ ...filters, ...pick })} />}
      {!OTHER_LISTS.includes(activeTab) && (
        <ApplicationFilterBar
          key={`${activeTab}-${followed}`}
          type={listType}
          value={filters}
          onChange={changeFilters}
          summary={summary}
          withArchived={careersOnly}
        />
      )}

      {/* Loading state */}
      {loading && activeTab !== "tax_exemption" ? (
        <div className="p-16 flex flex-col items-center justify-center text-slate-400 gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          <p className="text-xs">Fetching inbound submissions...</p>
        </div>
      ) : activeTab === "tax_exemption" ? (
        /* ── TAX EXEMPTION (80G) DONATION CLAIMS ── */
        <Tax80GRegister />
      ) : activeTab === "contact_inquiries" ? (
        /* ── INBOUND CONTACT INQUIRIES (ACTIVE ONLY) ── */
        activeContacts.length === 0 ? (
          <div className="p-16 rounded-2xl bg-white border border-slate-200 text-center text-slate-500 text-xs shadow-xs">
            No active contact enquiries found.
          </div>
        ) : (
          <div className="space-y-4">
            {activeContacts.map((c) => (
              <div
                key={c._id}
                id={`enquiry-${c._id}`}
                className={`p-5 rounded-2xl bg-white border flex flex-col md:flex-row md:items-center justify-between gap-4 group hover:border-[#f97316]/40 transition shadow-xs ${
                  c._id === linkedRecord ? "border-[#f97316] ring-2 ring-[#f97316]/25" : "border-slate-200"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-orange-50 text-[#ea580c] border border-orange-200">
                      {c.source || "Contact Page"}
                    </span>
                    {c.referenceNumber && (
                      <span className="text-[11px] font-mono text-slate-500">{c.referenceNumber}</span>
                    )}
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-[#071527]">{c.name}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                      <a href={`mailto:${c.email}`} className="hover:text-blue-400">{c.email}</a>
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      <span>{c.countryCode || "+91"} {c.phone}</span>
                    </span>
                    {(c.cityDistrict || c.state) && <span>📍 {[c.cityDistrict, c.state, c.pinCode].filter(Boolean).join(", ")}</span>}
                    {c.preferredContactMethod && <span>Reply by: <b className="text-slate-700">{c.preferredContactMethod}</b></span>}
                    {c.regionalOfficeTarget && <span>Office: <b className="text-slate-700">{c.regionalOfficeTarget}</b></span>}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 mt-2 text-xs text-slate-700">
                    <div className="font-semibold text-[#071527] mb-1">{c.subject || "Subject"}</div>
                    <p className="whitespace-pre-line break-words">{c.message}</p>
                  </div>
                  <EnglishTranslation kind="contact" id={c._id} language={c.preferredLanguage} typed={c.metadata?.typed} saved={c.englishTranslation} canEdit={can("cms.contact:edit")} name={c.name} onNamed={(name) => setContacts((list) => list.map((x) => (x._id === c._id ? { ...x, name } : x)))} />
                </div>

                <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200">
                  <select
                    value={c.status || "Unread"}
                    onChange={(e) => handleContactStatus(c._id, e.target.value)}
                    disabled={!canEditContacts}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-orange-600 font-bold outline-none cursor-pointer hover:border-orange-500 shadow-sm transition"
                  >
                    <option value="Unread">New</option>
                    <option value="Read">Read</option>
                    <option value="Assigned">Assigned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Responded">Responded</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                    <option value="Archived">Move to Archive</option>
                  </select>
                </div>
              </div>
            ))}
            {pager(meta, setPage)}
          </div>
        )
      ) : activeTab === "archived" ? (
        /* ── DEDICATED ARCHIVE HUB (SEPARATE VIEW) ── */
        totalArchivedCount === 0 ? (
          <div className="p-16 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Inbox className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-800">Archive repository is currently empty</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              When you set an application or contact enquiry's status to "Archived", it will be safely moved here away from active queues.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-600 flex items-center justify-center shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Archived Submissions Repository</h3>
                  <p className="text-xs text-slate-500">
                    These items are hidden from active queues. You can restore any item to active status anytime.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-700 border border-amber-500/30 whitespace-nowrap">
                {totalArchivedCount} Archived
              </span>
            </div>

            {/* Archived Applications */}
            {archivedApps.map((item) => (
              <div
                key={item._id}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4 group hover:border-amber-300 transition shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                      <Archive className="w-3 h-3" />
                      Archived {item.type}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{item.applicationId || item._id}</span>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      <span>{new Date(item.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{item.fullName}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <a href={`mailto:${item.email}`} className="hover:text-orange-600">{item.email}</a>
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{item.countryCode || "+91"} {item.phone}</span>
                    </span>
                    {item.city && <span>📍 {[item.city, item.state].filter(Boolean).join(", ")}</span>}
                    {item.organization && <span>🏢 {item.organization}</span>}
                    {LISTING[item.formData?.recognition] && <span>👁 {LISTING[item.formData.recognition]}</span>}
                  </div>

                  {item.message && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 mt-2 text-xs text-slate-700">
                      <span className="text-slate-500 font-semibold mr-1.5">Note:</span>
                      <span className="italic">"{item.message}"</span>
                    </div>
                  )}

                  <ApplicationFiles item={item} linkFor={getDocDownloadUrl} />
                  <AllDetails rows={applicationRows(item)} />
                  <EnglishTranslation kind="application" id={item._id} language={item.preferredLanguage} typed={item.formData?.typed} saved={item.englishTranslation} canEdit={canReview(item.type)} />
                </div>

                {/* Restore / Status Actions */}
                <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200">
                  {canReview(item.type) ? (
                    <>
                      <button
                        onClick={() => handleApplicationStatus(item._id, "Pending")}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-[#f97316] hover:text-white text-[#ea580c] text-xs font-bold border border-orange-200 transition cursor-pointer shadow-xs"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>Restore to Active</span>
                      </button>
                      <select
                        value={item.status || "Archived"}
                        onChange={(e) => handleApplicationStatus(item._id, e.target.value)}
                        className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-bold outline-none cursor-pointer hover:border-orange-500 shadow-sm transition"
                      >
                        <option value="Archived">Status: Archived</option>
                        <option value="Pending">Restore as Pending</option>
                        <option value="Under Review">Restore as Under Review</option>
                        <option value="Shortlisted">Restore as Shortlisted</option>
                        <option value="Approved">Restore as Approved</option>
                        <option value="Contacted">Restore as Contacted</option>
                        <option value="Rejected">Restore as Rejected</option>
                      </select>
                    </>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200">
                      {item.status || "Archived"}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {pager(meta, setPage)}

            {/* Archived Contacts (if any) */}
            {archivedContacts.map((c) => (
              <div
                key={c._id}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4 group hover:border-amber-300 transition shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                      <Archive className="w-3 h-3" />
                      Archived Enquiry
                    </span>
                    {c.referenceNumber && (
                      <span className="text-[11px] font-mono text-slate-500">{c.referenceNumber}</span>
                    )}
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-500" />
                      <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{c.name}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <a href={`mailto:${c.email}`} className="hover:text-blue-600">{c.email}</a>
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{c.countryCode || "+91"} {c.phone}</span>
                    </span>
                    {(c.cityDistrict || c.state) && <span>📍 {[c.cityDistrict, c.state, c.pinCode].filter(Boolean).join(", ")}</span>}
                    {c.preferredContactMethod && <span>Reply by: <b className="text-slate-700">{c.preferredContactMethod}</b></span>}
                    {c.regionalOfficeTarget && <span>Office: <b className="text-slate-700">{c.regionalOfficeTarget}</b></span>}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 mt-2 text-xs text-slate-700">
                    <div className="font-semibold text-[#071527] mb-1">{c.subject || "Subject"}</div>
                    <p className="whitespace-pre-line break-words">{c.message}</p>
                  </div>
                  <EnglishTranslation kind="contact" id={c._id} language={c.preferredLanguage} typed={c.metadata?.typed} saved={c.englishTranslation} canEdit={can("cms.contact:edit")} name={c.name} onNamed={(name) => setContacts((list) => list.map((x) => (x._id === c._id ? { ...x, name } : x)))} />
                </div>

                <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200">
                  <button
                    onClick={() => handleContactStatus(c._id, "Unread")}
                    disabled={!canEditContacts}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-[#f97316] hover:text-white text-[#ea580c] text-xs font-bold border border-orange-200 transition cursor-pointer shadow-xs"
                  >
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    <span>Restore to Active</span>
                  </button>
                  <select
                    value={c.status || "Archived"}
                    onChange={(e) => handleContactStatus(c._id, e.target.value)}
                    disabled={!canEditContacts}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-bold outline-none cursor-pointer hover:border-orange-500 shadow-sm transition"
                  >
                    <option value="Archived">Status: Archived</option>
                    <option value="Unread">Restore as New</option>
                    <option value="Read">Restore as Read</option>
                    <option value="Resolved">Restore as Resolved</option>
                  </select>
                </div>
              </div>
            ))}
            {pager(meta2, setPage2)}
          </div>
        )
      ) : (
        /* ── INBOUND ACTIVE APPLICATIONS (VOLUNTEER / CAREER / PARTNER / SPONSOR / MENTOR) ── */
        activeApps.length === 0 ? (
          <div className="p-16 rounded-2xl bg-white border border-slate-200 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              {archivedAppsTotal > 0 ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              ) : (
                <Inbox className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <p className="text-sm font-bold text-slate-900">
              {filtering
                ? "No applications match these filters."
                : archivedAppsTotal > 0
                ? "No active pending applications in this category"
                : "No applications found in this category."}
            </p>
            {archivedAppsTotal > 0 && !filtering && (
              <>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {archivedAppsTotal} submission{archivedAppsTotal > 1 ? "s have" : " has"} been archived and moved out of this active queue.
                </p>
                <button
                  onClick={() => setActiveTab("archived")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-600 text-xs font-bold border border-orange-200 transition cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>View Archived Submissions ({archivedAppsTotal})</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {activeApps.map((item) => (
              <div
                key={item._id}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4 group hover:border-slate-300 transition shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-orange-50 text-orange-600 border border-orange-200">
                      {item.type}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{item.applicationId || item._id}</span>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      <span>{new Date(item.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{item.fullName}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <a href={`mailto:${item.email}`} className="hover:text-orange-600">{item.email}</a>
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{item.countryCode || "+91"} {item.phone}</span>
                    </span>
                    {item.city && <span>📍 {[item.city, item.state].filter(Boolean).join(", ")}</span>}
                    {item.organization && <span>🏢 {item.organization}</span>}
                    {LISTING[item.formData?.recognition] && <span>👁 {LISTING[item.formData.recognition]}</span>}
                  </div>

                  {item.type === "career" ? (
                    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
                      {[
                        ["Applied for", item.formData?.position || item.message],
                        ["Qualification", item.formData?.qualification],
                        ["Experience", item.formData?.experience],
                      ]
                        .filter(([, v]) => v)
                        .map(([k, v]) => (
                          <div key={k} className="flex gap-1.5">
                            <dt className="text-slate-500">{k}:</dt>
                            <dd className="font-semibold text-slate-800">{v}</dd>
                          </div>
                        ))}
                    </dl>
                  ) : item.message && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 mt-2 text-xs text-slate-700">
                      <span className="text-slate-500 font-semibold mr-1.5">Note:</span>
                      <span className="italic">"{item.message}"</span>
                    </div>
                  )}

                  <ApplicationFiles item={item} linkFor={getDocDownloadUrl} />
                  <AllDetails rows={applicationRows(item)} />
                  <EnglishTranslation kind="application" id={item._id} language={item.preferredLanguage} typed={item.formData?.typed} saved={item.englishTranslation} canEdit={canReview(item.type)} />
                </div>

                {/* Status Action */}
                <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200">
                  {canReview(item.type) ? (
                    <select
                      value={item.status || "Pending"}
                      onChange={(e) => handleApplicationStatus(item._id, e.target.value)}
                      className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-orange-600 font-bold outline-none cursor-pointer hover:border-orange-500 shadow-sm transition"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Shortlisted">Shortlisted</option>
                      <option value="Approved">Approved</option>
                      <option value="Contacted">Contacted</option>
                      <option value="Rejected">Rejected</option>
                      <option value="Archived">Move to Archive</option>
                    </select>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200">
                      {item.status || "Pending"}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {pager(meta, setPage)}
          </div>
        )
      )}
    </div>
  );
}
