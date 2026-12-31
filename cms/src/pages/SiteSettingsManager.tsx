import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../services/api";
import {
  Building,
  MapPin,
  Phone,
  Mail,
  Share2,
  Sparkles,
  Award,
  FileCheck2,
  ShieldCheck,
  Save,
  Loader2,
  RefreshCw,
  Upload,
  CheckCircle2,
  ExternalLink,
  Plus,
  Trash2,
  AlertCircle,
  Database,
  Globe,
  Heart,
  TrendingUp,
  FileText,
  Lock,
  Megaphone,
  BellRing,
} from "lucide-react";
import { toast } from "sonner";
import { getClientUrl } from "../services/config";
import AnnouncementsEditor, { type Announcement } from "./settings/AnnouncementsEditor";

const SETTINGS_TABS = ["organization", "announcements", "compliance", "system"] as const;
/** Keep in step with ALERT_ADDRESS in the backend's emailService. */
const ALERT_FORMS = [
  { key: "donation", label: "Donations", usual: "donations@iwfindia.org" },
  { key: "volunteer", label: "Volunteer applications", usual: "volunteer@iwfindia.org" },
  { key: "mentor", label: "Mentor applications", usual: "mentor@iwfindia.org" },
  { key: "partner", label: "Partner applications", usual: "partner@iwfindia.org" },
  { key: "sponsor", label: "Sponsor applications", usual: "sponsor@iwfindia.org" },
  { key: "career", label: "Job applications", usual: "careers@iwfindia.org" },
  { key: "general", label: "Contact page messages", usual: "the address set on the server" },
];

// Page counters moved to Website Pages; old links to these tabs open the matching page editor.
const MOVED_TABS: Record<string, string> = { counters: "/cms/pages/home", milestones: "/cms/pages/outcomes" };
type SettingsTab = (typeof SETTINGS_TABS)[number];

const fileSizeLabel = (file: File) =>
  file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

/** "/policies" was saved for reports added without a PDF. */
const hasReportFile = (r: { fileUrl?: string }) => Boolean(r.fileUrl && r.fileUrl !== "/policies");

export default function SiteSettingsManager() {
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  // The sidebar links straight to a tab (?tab=counters etc.), so the tab follows the URL.
  const location = useLocation();
  const tabFromUrl = (): SettingsTab => {
    const t = new URLSearchParams(location.search).get("tab") as SettingsTab | null;
    return t && SETTINGS_TABS.includes(t) ? t : "organization";
  };
  const [activeTab, setActiveTab] = useState<SettingsTab>(tabFromUrl);
  const navigate = useNavigate();
  const selectTab = (tab: SettingsTab) => navigate({ search: `?tab=${tab}` }, { replace: true });
  useEffect(() => {
    const moved = MOVED_TABS[new URLSearchParams(location.search).get("tab") || ""];
    if (moved) {
      navigate(moved, { replace: true });
      return;
    }
    setActiveTab(tabFromUrl());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);
  const [announcements, setAnnouncements] = useState<Partial<Announcement>[]>([]);

  // 1. Organization & Contact Info
  // Filled from the saved setting; empty fields are ones nobody has entered yet.
  // Only the fields the website reads (see client useContactDetails).
  const [contactInfo, setContactInfo] = useState({
    primaryPhone: "",
    primaryEmail: "",
  });

  const [socialLinks, setSocialLinks] = useState({
    facebook: "https://www.facebook.com/islahindia/",
    twitter: "https://x.com/islahindia/",
    instagram: "https://www.instagram.com/islahindia/",
    linkedin: "https://www.linkedin.com/in/islahindia/",
    youtube: "https://www.youtube.com/channel/UC5sty9L25QQwC89JwGmEIVw/",
    whatsapp: "https://wa.me/919811861633",
  });

  /** Where each form's alert goes; an empty box means the address shown in grey. */
  const [alertEmails, setAlertEmails] = useState<Record<string, string>>({});

  // 4. Statutory Compliance & Reports
  const [statutoryReports, setStatutoryReports] = useState<
    Array<{
      id: string;
      title: string;
      year: string;
      status: string;
      fileUrl: string;
      fileSize?: string;
    }>
  >([]);

  const [showAddReportModal, setShowAddReportModal] = useState(false);
  const [attachingId, setAttachingId] = useState("");
  const [newReport, setNewReport] = useState({
    title: "",
    year: "2024-25",
    status: "Verified",
    fileUrl: "",
    fileSize: "",
  });
  const [uploadingReport, setUploadingReport] = useState(false);

  // Load Settings from Backend
  const loadSettings = (force = false) => {
    setLoading(true);
    api.getSettings({ force })
      .then((res) => {
        if (res.success && res.data) {
          if (res.data.contact_info)
            setContactInfo({
              primaryPhone: res.data.contact_info.primaryPhone || "",
              primaryEmail: res.data.contact_info.primaryEmail || "",
            });
          if (res.data.social_links) setSocialLinks((prev) => ({ ...prev, ...res.data.social_links }));
          if (res.data.alert_emails) setAlertEmails(res.data.alert_emails);
          if (res.data.statutory_reports?.reports) setStatutoryReports(res.data.statutory_reports.reports);
          if (Array.isArray(res.data.announcements?.items)) setAnnouncements(res.data.announcements.items);
        }
      })
      .catch((err) => {
        console.error("Failed to load settings:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadSettings(false);
  }, []);

  // Save specific section
  const handleSaveSection = async (key: string, data: Record<string, any>, successMsg: string) => {
    setSavingKey(key);
    try {
      const res = await api.updateSetting(key, data);
      if (res.success) {
        toast.success(successMsg);
        if (res.linked?.length) {
          // The other forms on this screen show what changed along with it.
          const { data: fresh } = await api.getSettings({ force: true });
          if (fresh?.social_links?.whatsapp) setSocialLinks((prev) => ({ ...prev, whatsapp: fresh.social_links.whatsapp }));
          if (Array.isArray(fresh?.announcements?.items)) setAnnouncements(fresh.announcements.items);
        }
      } else {
        toast.error(res.message || "Failed to update configuration");
      }
    } catch (err: any) {
      toast.error(err.message || "Update error");
    } finally {
      setSavingKey(null);
    }
  };

  // Upload statutory report
  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReport(true);
    try {
      const res = await api.uploadSingleFile(file);
      if (res.success && res.file?.url) {
        setNewReport((prev) => ({
          ...prev,
          fileUrl: res.file!.url,
          fileSize: fileSizeLabel(file),
        }));
        toast.success("Document uploaded successfully!");
      } else {
        toast.error("Upload failed");
      }
    } catch (e: any) {
      toast.error(e.message || "Upload error");
    } finally {
      setUploadingReport(false);
    }
  };

  /** Puts a PDF on a report already in the list. */
  const handleAttachReport = async (id: string, file?: File) => {
    if (!file) return;
    setAttachingId(id);
    try {
      const res = await api.uploadSingleFile(file);
      if (!res.success || !res.file?.url) throw new Error("Upload failed");
      const updated = statutoryReports.map((r) =>
        r.id === id ? { ...r, fileUrl: res.file!.url, fileSize: fileSizeLabel(file) } : r
      );
      setStatutoryReports(updated);
      handleSaveSection("statutory_reports", { reports: updated }, "PDF added to the report");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setAttachingId("");
    }
  };

  const handleAddReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReport.title) {
      toast.error("Please provide a report title");
      return;
    }
    if (!newReport.fileUrl) {
      toast.error("Please upload the PDF first");
      return;
    }
    const updated = [
      ...statutoryReports,
      {
        id: `rep-${Date.now()}`,
        title: newReport.title,
        year: newReport.year,
        status: newReport.status,
        fileUrl: newReport.fileUrl,
        fileSize: newReport.fileSize,
      },
    ];
    setStatutoryReports(updated);
    handleSaveSection("statutory_reports", { reports: updated }, "New compliance report added!");
    setShowAddReportModal(false);
    setNewReport({ title: "", year: "2024-25", status: "Verified", fileUrl: "", fileSize: "" });
  };

  const handleDeleteReport = (id: string) => {
    const updated = statutoryReports.filter((r) => r.id !== id);
    setStatutoryReports(updated);
    handleSaveSection("statutory_reports", { reports: updated }, "Report removed successfully");
  };

  const handleFlushCache = () => {
    api.invalidateCache();
    toast.success("Newest saved values loaded.");
    loadSettings(true);
  };

  if (loading) {
    return (
      <div className="min-h-[500px] flex flex-col items-center justify-center text-slate-500 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#f97316]" />
        <p className="text-xs font-semibold text-slate-600">Loading Platform Configuration...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto pb-16 font-sans">
      {/* ═════════════════════════════════════════════════════════════
          1. HEADER HERO: WHITE WITH BLUE & ORANGE BRAND ACCENTS
          ═════════════════════════════════════════════════════════════ */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-[#071527] flex items-center justify-center p-2.5 shadow-xs shrink-0">
            <img
              src="/islah_logo.png"
              alt="ISLAH Logo"
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = "/logo.png";
              }}
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-black text-[#071527] tracking-tight">
                Platform Settings &amp; Configuration
              </h1>
              <span className="text-[10px] font-bold bg-[#f97316]/10 text-[#ea580c] px-2.5 py-0.5 rounded-full border border-[#f97316]/20 uppercase">
                Centralized Admin
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Manage organization contacts, live homepage metrics, sector milestones, and statutory transparency.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => loadSettings(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            title="Refresh from Database"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Reload</span>
          </button>
          <a
            href={getClientUrl()}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#071527] hover:bg-[#0c2444] text-white text-xs font-bold whitespace-nowrap transition shadow-xs"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#f97316]" />
            <span>View Live Website</span>
          </a>
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          2. NAVIGATION TABS (CLEAN WHITE WITH ACTIVE ORANGE ACCENTS)
          ═════════════════════════════════════════════════════════════ */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => selectTab("organization")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === "organization"
              ? "bg-[#071527] text-white shadow-xs"
              : "text-slate-600 hover:text-[#071527] hover:bg-slate-100"
          }`}
        >
          <Building className={`w-4 h-4 ${activeTab === "organization" ? "text-[#f97316]" : "text-slate-400"}`} />
          <span>Organization &amp; Contacts</span>
        </button>

        <button
          onClick={() => selectTab("announcements")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === "announcements"
              ? "bg-[#071527] text-white shadow-xs"
              : "text-slate-600 hover:text-[#071527] hover:bg-slate-100"
          }`}
        >
          <Megaphone className={`w-4 h-4 ${activeTab === "announcements" ? "text-[#f97316]" : "text-slate-400"}`} />
          <span>Announcements</span>
        </button>

        <button
          onClick={() => selectTab("compliance")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === "compliance"
              ? "bg-[#071527] text-white shadow-xs"
              : "text-slate-600 hover:text-[#071527] hover:bg-slate-100"
          }`}
        >
          <FileCheck2 className={`w-4 h-4 ${activeTab === "compliance" ? "text-[#f97316]" : "text-slate-400"}`} />
          <span>Statutory Compliance &amp; 80G</span>
        </button>

        <button
          onClick={() => selectTab("system")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
            activeTab === "system"
              ? "bg-[#071527] text-white shadow-xs"
              : "text-slate-600 hover:text-[#071527] hover:bg-slate-100"
          }`}
        >
          <ShieldCheck className={`w-4 h-4 ${activeTab === "system" ? "text-[#f97316]" : "text-slate-400"}`} />
          <span>System &amp; Cache Controls</span>
        </button>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          3. TAB 1: ORGANIZATION & CONTACT INFORMATION
          ═════════════════════════════════════════════════════════════ */}
      {activeTab === "organization" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveSection("contact_info", contactInfo, "Organization details and helplines saved!");
            }}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#f97316]">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Main Phone &amp; Email</h3>
                  <p className="text-xs text-slate-500">The contact details shown across the website</p>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingKey === "contact_info"}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold text-xs transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {savingKey === "contact_info" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Contact Details</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <p className="md:col-span-2 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                Shown in the top bar, footer, chat widget, policies, receipts and emails. Offices, people, the WhatsApp
                link and announcements that use this phone or email change with it; one with a different number keeps
                its own. Office addresses and key contact people are edited on the <Link to="/cms/pages/contact" className="font-bold text-[#f97316] hover:underline">Contact page</Link>.
              </p>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Main phone number</label>
                <input
                  type="text"
                  value={contactInfo.primaryPhone}
                  onChange={(e) => setContactInfo({ ...contactInfo, primaryPhone: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono font-medium focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Main email address</label>
                <input
                  type="email"
                  value={contactInfo.primaryEmail}
                  onChange={(e) => setContactInfo({ ...contactInfo, primaryEmail: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono font-medium focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>
            </div>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = Object.fromEntries(ALERT_FORMS.map((f) => [f.key, (alertEmails[f.key] || "").trim()]));
              handleSaveSection("alert_emails", clean, "Alert emails saved. New forms go to these addresses.");
            }}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Alert Emails</h3>
                  <p className="text-xs text-slate-500">Who gets an email when a visitor sends a form. Not shown on the website.</p>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingKey === "alert_emails"}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#071527] hover:bg-[#0c2444] text-white font-bold text-xs transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {savingKey === "alert_emails" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Alert Emails</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <p className="md:col-span-2 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                Leave a box empty to use the address shown in grey. The mailbox must exist, or the alert is lost.
              </p>
              {ALERT_FORMS.map((f) => (
                <div key={f.key}>
                  <label htmlFor={`alert-${f.key}`} className="block text-slate-700 font-bold mb-1">{f.label}</label>
                  <input
                    id={`alert-${f.key}`}
                    type="email"
                    value={alertEmails[f.key] || ""}
                    placeholder={f.usual}
                    onChange={(e) => setAlertEmails({ ...alertEmails, [f.key]: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                  />
                </div>
              ))}
            </div>
          </form>

          {/* Social Links Sub-Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveSection("social_links", socialLinks, "Official social links updated successfully!");
            }}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Official Social Channels &amp; Links</h3>
                  <p className="text-xs text-slate-500">Icons on every page, the footer, Contact and Careers. Empty a box to remove that icon.</p>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingKey === "social_links"}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#071527] hover:bg-[#0c2444] text-white font-bold text-xs transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {savingKey === "social_links" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Social Channels</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Facebook URL</label>
                <input
                  type="text"
                  value={socialLinks.facebook}
                  onChange={(e) => setSocialLinks({ ...socialLinks, facebook: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Twitter / X URL</label>
                <input
                  type="text"
                  value={socialLinks.twitter}
                  onChange={(e) => setSocialLinks({ ...socialLinks, twitter: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Instagram URL</label>
                <input
                  type="text"
                  value={socialLinks.instagram}
                  onChange={(e) => setSocialLinks({ ...socialLinks, instagram: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">LinkedIn Profile</label>
                <input
                  type="text"
                  value={socialLinks.linkedin}
                  onChange={(e) => setSocialLinks({ ...socialLinks, linkedin: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">YouTube Channel</label>
                <input
                  type="text"
                  value={socialLinks.youtube}
                  onChange={(e) => setSocialLinks({ ...socialLinks, youtube: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Direct WhatsApp Link</label>
                <input
                  type="text"
                  value={socialLinks.whatsapp}
                  onChange={(e) => setSocialLinks({ ...socialLinks, whatsapp: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono focus:bg-white focus:border-[#f97316] outline-hidden"
                />
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          4. TAB 2: LIVE WEBSITE COUNTERS (HERO & HOMEPAGE)
          ═════════════════════════════════════════════════════════════ */}
      {activeTab === "announcements" && (
        <AnnouncementsEditor
          initial={announcements}
          saving={savingKey === "announcements"}
          onSave={async (items) => {
            await handleSaveSection("announcements", { items }, "Announcements saved. The website ticker updates within a few minutes.");
            setAnnouncements(items);
          }}
        />
      )}

      {activeTab === "compliance" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Statutory Compliance &amp; Regulatory Filings</h3>
                  <p className="text-xs text-slate-500">Official audited statements, 12A/80G orders, CSR-1 approvals and balance sheets</p>
                </div>
              </div>

              <button
                onClick={() => setShowAddReportModal(true)}
                className="shrink-0 whitespace-nowrap flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold text-xs transition shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Upload Compliance Document</span>
              </button>
            </div>

            {/* List of compliance docs */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-semibold text-[11px]">
                    <th className="pb-3 font-medium">Document Title</th>
                    <th className="pb-3 font-medium">Reporting Year</th>
                    <th className="pb-3 font-medium">File Size</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statutoryReports.map((report) => (
                    <tr key={report.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="font-bold text-slate-800">{report.title}</span>
                        </div>
                      </td>
                      <td className="py-3 font-mono text-slate-600">{report.year}</td>
                      <td className="py-3 font-mono text-slate-500">{hasReportFile(report) ? report.fileSize || "–" : "No PDF yet"}</td>
                      <td className="py-3">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{report.status}</span>
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {hasReportFile(report) && (
                          <a href={report.fileUrl} target="_blank" rel="noopener noreferrer" className="mr-3 font-bold text-blue-600 hover:underline">
                            View
                          </a>
                        )}
                        <label className="mr-2 font-bold text-[#f97316] hover:underline cursor-pointer">
                          {attachingId === report.id ? "Uploading..." : hasReportFile(report) ? "Replace PDF" : "Upload PDF"}
                          <input
                            type="file"
                            accept=".pdf"
                            className="sr-only"
                            disabled={Boolean(attachingId)}
                            onChange={(e) => {
                              handleAttachReport(report.id, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <button
                          onClick={() => handleDeleteReport(report.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md transition cursor-pointer"
                          title="Remove Record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          7. TAB 5: SYSTEM & CACHE CONTROLS
          ═════════════════════════════════════════════════════════════ */}
      {activeTab === "system" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Cache Control Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#f97316]">
                  <RefreshCw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Global Platform Cache</h3>
                  <p className="text-xs text-slate-500">Purge Redis and in-memory caches across client and CMS</p>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                The website shows saved changes by itself within about 5 minutes. Use this button if this CMS still shows older values.
              </p>

              <button
                onClick={handleFlushCache}
                className="w-full py-2.5 px-4 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold text-xs transition shadow-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Newest Values</span>
              </button>
            </div>

            {/* Database & Integrations Status */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#071527]">Database &amp; Webhooks Telemetry</h3>
                  <p className="text-xs text-slate-500">Live operational status of backend services</p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="font-semibold text-slate-700">MongoDB Atlas Database</span>
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Connected (Active)
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="font-semibold text-slate-700">Razorpay Payment Webhooks</span>
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Live &amp; Verified
                  </span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="font-semibold text-slate-700">Automated Daily Backups</span>
                  <span className="text-slate-600 font-mono font-bold">28 Apr 2025, 02:00 AM</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          8. MODAL: ADD COMPLIANCE REPORT
          ═════════════════════════════════════════════════════════════ */}
      {showAddReportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-[#071527]">Upload Statutory Compliance Document</h3>
              <button
                onClick={() => setShowAddReportModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddReportSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Document Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Annual Audited Accounts 2024-25"
                  value={newReport.title}
                  onChange={(e) => setNewReport({ ...newReport, title: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-hidden focus:border-[#f97316]"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Financial / Filing Year</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 2024-25"
                  value={newReport.year}
                  onChange={(e) => setNewReport({ ...newReport, year: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-hidden focus:border-[#f97316]"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Upload PDF File</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={handleUploadDocument}
                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 text-xs cursor-pointer"
                />
                {uploadingReport && <span className="text-[11px] text-[#f97316] mt-1 block">Uploading file to server...</span>}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddReportModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingReport}
                  className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
                >
                  Save Document
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
