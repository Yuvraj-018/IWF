import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HeartPulse, ClipboardCheck, Newspaper, FileText, Award, Loader2, RefreshCw, CheckCircle2, XCircle, Send, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

type Queue = { news: any[]; publications: any[]; updates: any[]; patients: any[] };

const when = (d?: string) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/**
 * One queue for everything waiting on a reviewer: news/events, documents and programme updates.
 * Each list is a single small query; actions call the same endpoints as the individual managers,
 * so separation-of-duties checks still apply on the server.
 */
export default function ContentApprovals() {
  const { can } = useAuth();
  const canPublishNews = can("cms.news:publish") || can("cms.content:approve");
  const canReviewNews = canPublishNews || can("cms.content:review");
  const canApproveDocs = can("cms.publication:publish") || can("cms.content:approve");
  const canApproveUpdates = can("programme.impact:approve");
  const canClosePatients = can("cms.patient:publish");

  const [queue, setQueue] = useState<Queue>({ news: [], publications: [], updates: [], patients: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [submitted, approved, docs, updates, patients] = await Promise.all([
      canReviewNews ? api.listNews({ status: "submitted", page: 1, limit: 50 }, { force: true }) : null,
      canPublishNews ? api.listNews({ status: "approved", page: 1, limit: 50 }, { force: true }) : null,
      canApproveDocs ? api.listPublications({ approvalStatus: "pending", page: 1, limit: 50 }, { force: true }) : null,
      canApproveUpdates ? api.listProgrammeUpdates("submitted") : null,
      canClosePatients ? api.listPatientRecords({ tab: "waiting", page: 1, limit: 50 }) : null,
    ]);
    setQueue({
      news: [...(submitted?.data || []), ...(approved?.data || [])],
      publications: docs?.data || [],
      updates: updates?.data || [],
      patients: patients?.data || [],
    });
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (key: string, fn: () => Promise<any>, ok: string) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (res?.success) {
      toast.success(res.message || ok);
      load();
    } else {
      toast.error(res?.message || "Action failed");
    }
  };

  const askNote = (label: string) => {
    const note = window.prompt(label);
    return note && note.trim() ? note.trim() : null;
  };

  const total = queue.news.length + queue.publications.length + queue.updates.length + queue.patients.length;
  const btn = "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50";

  const Section = ({ icon: Icon, title, count, manageTo, children }: { icon: any; title: string; count: number; manageTo: string; children: React.ReactNode }) => (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-[#f97316]" />
          <h3 className="text-sm font-bold text-[#071527]">{title}</h3>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{count}</span>
        </div>
        <Link to={manageTo} className="text-[11px] font-bold text-[#f97316] hover:text-[#ea580c] inline-flex items-center gap-1">
          Open manager <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
      {count === 0 ? <p className="px-5 py-6 text-xs text-slate-400">Nothing waiting.</p> : <div className="divide-y divide-slate-100">{children}</div>}
    </div>
  );

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-12 font-sans">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#f97316]">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-[#071527]">Content Approvals</h1>
            <p className="text-xs text-slate-500">
              {loading ? "Loading…" : `${total} item${total === 1 ? "" : "s"} waiting for review or publishing`}
            </p>
          </div>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#f97316]" />
        </div>
      ) : (
        <>
          {canReviewNews && (
            <Section icon={Newspaper} title="News, Events & Notices" count={queue.news.length} manageTo="/news">
              {queue.news.map((n) => (
                <div key={n._id} className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#071527] truncate">{n.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {n.category} · {n.status === "approved" ? "approved, not yet published" : "submitted for review"} · {when(n.updatedAt)}
                      {n.updatedBy ? ` · ${n.updatedBy}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {n.status === "submitted" && canPublishNews && (
                      <button disabled={busy === n._id} onClick={() => run(n._id, () => api.newsWorkflow(n._id, "approve"), "Approved")} className={`${btn} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}>
                        <CheckCircle2 className="w-3 h-3" /> Approve
                      </button>
                    )}
                    {n.status === "approved" && canPublishNews && (
                      <button disabled={busy === n._id} onClick={() => run(n._id, () => api.newsWorkflow(n._id, "publish"), "Published")} className={`${btn} bg-[#071527] text-white hover:bg-[#0c2444]`}>
                        <Send className="w-3 h-3" /> Publish
                      </button>
                    )}
                    {n.status === "submitted" && (
                      <button
                        disabled={busy === n._id}
                        onClick={() => {
                          const note = askNote("What needs to change?");
                          if (note) run(n._id, () => api.newsWorkflow(n._id, "request_changes", { note }), "Sent back to the author");
                        }}
                        className={`${btn} bg-amber-50 text-amber-700 hover:bg-amber-100`}
                      >
                        Request changes
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </Section>
          )}

          {canApproveDocs && (
            <Section icon={FileText} title="Documents & Publications" count={queue.publications.length} manageTo="/publications">
              {queue.publications.map((d) => (
                <div key={d._id} className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#071527] truncate">{d.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {d.type}
                      {d.fy ? ` · FY ${d.fy}` : ""} · v{d.docVersion || "1.0"} · {d.visibility === "private" ? "internal" : "public"}
                      {d.createdBy ? ` · uploaded by ${d.createdBy}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {d.downloadUrl && (
                      <a href={d.downloadUrl} target="_blank" rel="noopener noreferrer" className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`}>
                        View file
                      </a>
                    )}
                    <button disabled={busy === d._id} onClick={() => run(d._id, () => api.setPublicationApproval(d._id, true), "Document approved")} className={`${btn} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}>
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                  </div>
                </div>
              ))}
            </Section>
          )}

          {canClosePatients && queue.patients.length > 0 && (
            <Section icon={HeartPulse} title="Patient cases to close" count={queue.patients.length} manageTo="/programmes/patient-reports?tab=waiting">
              {queue.patients.map((p) => (
                <div key={p.slug} className="px-5 py-3 text-xs flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[#071527]">{p.name}</p>
                    <p className="text-[11px] text-slate-500">{p.closing?.summary} · asked by {p.closing?.requestedBy}</p>
                  </div>
                  <Link to={`/programmes/patient-reports?tab=waiting&case=${p.slug}`} className={`${btn} bg-emerald-50 text-emerald-700 hover:bg-emerald-100 shrink-0`}>Check and decide</Link>
                </div>
              ))}
            </Section>
          )}

          {canApproveUpdates && (
            <Section icon={Award} title="Programme Progress Updates" count={queue.updates.length} manageTo="/programmes/initiatives">
              {queue.updates.map((u) => (
                <div key={u._id} className="px-5 py-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="font-bold text-[#071527] truncate">{u.initiativeId?.title || "Initiative"}</p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(u.periodFrom).toLocaleDateString("en-IN")} – {new Date(u.periodTo).toLocaleDateString("en-IN")} · v{u.version} · by {u.submittedBy || u.createdBy}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button disabled={busy === u._id} onClick={() => run(u._id, () => api.reviewProgrammeUpdate(u._id, "approve"), "Update approved")} className={`${btn} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}>
                        <CheckCircle2 className="w-3 h-3" /> Approve
                      </button>
                      <button
                        disabled={busy === u._id}
                        onClick={() => {
                          const note = askNote("Reason for returning this update:");
                          if (note) run(u._id, () => api.reviewProgrammeUpdate(u._id, "reject", note), "Update returned");
                        }}
                        className={`${btn} bg-rose-50 text-rose-700 hover:bg-rose-100`}
                      >
                        <XCircle className="w-3 h-3" /> Return
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-600 line-clamp-2">{u.activities}</p>
                </div>
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  );
}
