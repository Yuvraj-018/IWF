import { useEffect, useState } from "react";
import { X, Save, Send, CheckCircle2, XCircle, Loader2, Plus, History, Globe, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

export const INITIATIVE_STATUSES = [
  "Proposed",
  "Planned",
  "Active",
  "Temporarily Paused",
  "Completed",
  "Archived",
  "Upcoming",
] as const;

export const STATUS_TONE: Record<string, string> = {
  Proposed: "bg-slate-100 text-slate-600 border-slate-200",
  Planned: "bg-blue-50 text-blue-700 border-blue-200",
  Upcoming: "bg-blue-50 text-blue-700 border-blue-200",
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Temporarily Paused": "bg-amber-50 text-amber-700 border-amber-200",
  Completed: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Archived: "bg-slate-100 text-slate-500 border-slate-200",
};

const UPDATE_TONE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600 border-slate-200",
  submitted: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

const OFFICES = [
  { code: "", label: "—" },
  { code: "DBG", label: "Darbhanga" },
  { code: "DEL", label: "Delhi" },
  { code: "PAT", label: "Patna" },
  { code: "MRT", label: "Meerut" },
];

const input =
  "w-full border border-slate-200 rounded-xl p-2.5 font-medium text-slate-800 focus:outline-none focus:border-[#f97316] bg-white";
const labelCls = "block text-slate-700 font-semibold mb-1";

const toDateInput = (v?: string) => (v ? String(v).slice(0, 10) : "");
const toLines = (v?: string[]) => (Array.isArray(v) ? v.join("\n") : "");

const emptyUpdate = () => ({
  periodFrom: "",
  periodTo: "",
  activitiesPlanned: "",
  activities: "",
  outputs: "",
  outcomes: "",
  beneficiariesReached: "",
  progressPct: "",
  location: "",
  targetsResults: "",
  countingMethod: "",
  challenges: "",
  lessonsLearned: "",
  nextSteps: "",
  evidenceUrls: "",
  isPublic: false,
});

export default function InitiativeDetailModal({
  initiative,
  onClose,
  onSaved,
}: {
  initiative: any;
  onClose: () => void;
  onSaved: (updated: any) => void;
}) {
  const { can } = useAuth();
  const canEdit = can("programme.initiative:edit");
  const canPublish = can("programme.initiative:publish");
  const canCreateUpdate = can("programme.impact:create");
  const canSubmit = can("programme.impact:submit");
  const canApprove = can("programme.impact:approve");

  const [tab, setTab] = useState<"details" | "updates">("details");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => ({
    title: initiative.title || "",
    code: initiative.code || "",
    status: initiative.status || "Active",
    office: initiative.office || "",
    location: initiative.location || "",
    leadOfficer: initiative.leadOfficer || "",
    startDate: toDateInput(initiative.startDate),
    endDate: toDateInput(initiative.endDate),
    targetBeneficiaries: String(initiative.targetBeneficiaries ?? 0),
    allocatedBudget: String(initiative.allocatedBudget ?? 0),
    shortDescription: initiative.shortDescription || "",
    publicDescription: initiative.publicDescription || "",
    objectives: toLines(initiative.objectives),
    keyActivities: toLines(initiative.keyActivities),
    targetCommunity: initiative.targetCommunity || "",
    challenges: initiative.challenges || "",
    approach: initiative.approach || "",
    expectedOutcomes: toLines(initiative.expectedOutcomes),
    projects: toLines(initiative.projects),
    documentUrls: toLines(initiative.documentUrls),
    imageUrl: initiative.imageUrl || "",
  }));

  const [updates, setUpdates] = useState<any[]>([]);
  const [spent, setSpent] = useState<number | null>(null);
  const [loadingUpdates, setLoadingUpdates] = useState(false);
  const [editingUpdate, setEditingUpdate] = useState<{ id: string | null; data: ReturnType<typeof emptyUpdate> } | null>(null);

  const initiativeId = initiative._id || initiative.id;

  const loadUpdates = async () => {
    setLoadingUpdates(true);
    const res = await api.listInitiativeUpdates(initiativeId);
    if (res.success && Array.isArray(res.data)) {
      setUpdates(res.data);
      setSpent((res as any).totals?.spentRupees ?? null);
    }
    else toast.error(res.message || "Could not load progress updates.");
    setLoadingUpdates(false);
  };

  useEffect(() => {
    if (tab === "updates" && updates.length === 0) loadUpdates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const saveDetails = async (extra: Record<string, unknown> = {}) => {
    setSaving(true);
    const res = await api.updateInitiative(initiativeId, {
      ...form,
      targetBeneficiaries: Number(form.targetBeneficiaries) || 0,
      allocatedBudget: Number(form.allocatedBudget) || 0,
      ...extra,
    });
    setSaving(false);
    if (res.success && res.data) {
      toast.success(res.message || "Initiative saved.");
      onSaved(res.data);
    } else {
      toast.error(res.message || "Could not save initiative.");
    }
  };

  const togglePublic = () => {
    const next = initiative.publicationStatus === "published" ? "draft" : "published";
    if (next === "draft" && !window.confirm("Hide this initiative from the public website?")) return;
    saveDetails({ publicationStatus: next });
  };

  const saveUpdate = async (submit: boolean) => {
    if (!editingUpdate) return;
    const d = editingUpdate.data;
    if (!d.periodFrom || !d.periodTo || !d.activities.trim()) {
      toast.error("Reporting period and activities are required.");
      return;
    }
    const body = { ...d, submit };
    const res = editingUpdate.id
      ? await api.editProgrammeUpdate(editingUpdate.id, body)
      : await api.createProgrammeUpdate(initiativeId, body);
    if (!res.success) {
      toast.error(res.message || "Could not save update.");
      return;
    }
    // Editing an existing draft then submitting needs a separate submit call.
    if (submit && editingUpdate.id && res.data?.status === "draft") {
      const sub = await api.submitProgrammeUpdate(res.data._id);
      if (!sub.success) toast.error(sub.message || "Saved, but could not submit.");
    }
    toast.success(submit ? "Update submitted for review." : "Draft saved.");
    setEditingUpdate(null);
    loadUpdates();
  };

  const submitExisting = async (u: any) => {
    const res = await api.submitProgrammeUpdate(u._id);
    if (res.success) {
      toast.success("Submitted for review.");
      loadUpdates();
    } else toast.error(res.message || "Could not submit.");
  };

  const review = async (u: any, action: "approve" | "reject") => {
    let comments: string | undefined;
    if (action === "reject") {
      const reason = window.prompt("Reason for returning this update:");
      if (!reason?.trim()) return;
      comments = reason.trim();
    }
    const res = await api.reviewProgrammeUpdate(u._id, action, comments);
    if (res.success) {
      toast.success(action === "approve" ? "Update approved." : "Update returned.");
      loadUpdates();
    } else toast.error(res.message || "Review failed.");
  };

  const startEdit = (u?: any) => {
    if (!u) {
      setEditingUpdate({ id: null, data: emptyUpdate() });
      return;
    }
    setEditingUpdate({
      id: u._id,
      data: {
        periodFrom: toDateInput(u.periodFrom),
        periodTo: toDateInput(u.periodTo),
        activitiesPlanned: u.activitiesPlanned || "",
        targetsResults: u.targetsResults || "",
        countingMethod: u.countingMethod || "",
        lessonsLearned: u.lessonsLearned || "",
        activities: u.activities || "",
        outputs: u.outputs || "",
        outcomes: u.outcomes || "",
        beneficiariesReached: String(u.beneficiariesReached ?? ""),
        progressPct: u.progressPct === undefined ? "" : String(u.progressPct),
        location: u.location || "",
        challenges: u.challenges || "",
        nextSteps: u.nextSteps || "",
        evidenceUrls: toLines(u.evidenceUrls),
        isPublic: Boolean(u.isPublic),
      },
    });
  };

  const setF = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const setU = (k: keyof ReturnType<typeof emptyUpdate>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setEditingUpdate((cur) =>
      cur ? { ...cur, data: { ...cur.data, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value } } : cur
    );

  const isPublished = initiative.publicationStatus === "published";

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="text-sm font-black text-[#071527]">{initiative.title}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {initiative.sector} · {initiative.sectorCode}
              {initiative.code ? ` · ${initiative.code}` : ""}
              {initiative.lastUpdateAt ? ` · last progress update ${new Date(initiative.lastUpdateAt).toLocaleDateString("en-IN")}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canPublish && (
              <button
                onClick={togglePublic}
                disabled={saving}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-50 ${
                  isPublished
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
                title={isPublished ? "Shown on the website — click to hide" : "Hidden from the website — click to publish"}
              >
                {isPublished ? <Globe className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {isPublished ? "Public" : "Not public"}
              </button>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-md cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 px-5 pt-3 shrink-0">
          {(["details", "updates"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === t ? "bg-[#071527] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t === "details" ? "Details & Public Content" : "Progress Updates"}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto flex-1 text-xs space-y-4">
          {tab === "details" && (
            <fieldset disabled={!canEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Title</label>
                  <input className={input} value={form.title} onChange={setF("title")} />
                </div>
                <div>
                  <label className={labelCls}>Initiative Code</label>
                  <input className={input} value={form.code} onChange={setF("code")} placeholder="e.g. EDU-DBG-001" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>Status</label>
                  <select className={input} value={form.status} onChange={setF("status")}>
                    {INITIATIVE_STATUSES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Office</label>
                  <select className={input} value={form.office} onChange={setF("office")}>
                    {OFFICES.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Start Date</label>
                  <input type="date" className={input} value={form.startDate} onChange={setF("startDate")} />
                </div>
                <div>
                  <label className={labelCls}>End Date</label>
                  <input type="date" className={input} value={form.endDate} onChange={setF("endDate")} />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2">
                  <label className={labelCls}>Location / Coverage</label>
                  <input className={input} value={form.location} onChange={setF("location")} />
                </div>
                <div className="col-span-2">
                  <label className={labelCls}>Lead Officer</label>
                  <input className={input} value={form.leadOfficer} onChange={setF("leadOfficer")} />
                </div>
                <div className="col-span-2">
                  <label className={labelCls}>Target Beneficiaries</label>
                  <input type="number" min={0} className={input} value={form.targetBeneficiaries} onChange={setF("targetBeneficiaries")} />
                </div>
                <div className="col-span-2">
                  <label className={labelCls}>Planned Budget (₹)</label>
                  <input type="number" min={0} className={input} value={form.allocatedBudget} onChange={setF("allocatedBudget")} />
                  <p className="text-[10px] text-slate-400 mt-1">Planning figure only. Actual spend comes from approved expenses.</p>
                </div>
              </div>
              <div>
                <label className={labelCls}>Short Description (cards, max 400)</label>
                <input className={input} maxLength={400} value={form.shortDescription} onChange={setF("shortDescription")} />
              </div>
              <div>
                <label className={labelCls}>Public Description</label>
                <textarea rows={4} className={input} value={form.publicDescription} onChange={setF("publicDescription")} />
              </div>
              <div>
                <label className={labelCls}>Target community: who it is for</label>
                <input className={input} maxLength={400} value={form.targetCommunity} onChange={setF("targetCommunity")} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Need: the problem it answers</label>
                  <textarea rows={3} className={input} value={form.challenges} onChange={setF("challenges")} />
                </div>
                <div>
                  <label className={labelCls}>Approach: how the work is done</label>
                  <textarea rows={3} className={input} value={form.approach} onChange={setF("approach")} />
                </div>
                <div>
                  <label className={labelCls}>Expected outcomes (one per line)</label>
                  <textarea rows={3} className={input} value={form.expectedOutcomes} onChange={setF("expectedOutcomes")} />
                </div>
                <div>
                  <label className={labelCls}>Projects under it (one per line)</label>
                  <textarea rows={3} className={input} value={form.projects} onChange={setF("projects")} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Objectives (one per line)</label>
                  <textarea rows={4} className={input} value={form.objectives} onChange={setF("objectives")} />
                </div>
                <div>
                  <label className={labelCls}>Key Activities (one per line)</label>
                  <textarea rows={4} className={input} value={form.keyActivities} onChange={setF("keyActivities")} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Image URL</label>
                <input className={input} value={form.imageUrl} onChange={setF("imageUrl")} placeholder="https://..." />
              </div>
              <div>
                <label className={labelCls}>Document links for staff (one per line, not shown on the website)</label>
                <textarea rows={2} className={input} value={form.documentUrls} onChange={setF("documentUrls")} placeholder="https://..." />
              </div>
              {canEdit && (
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => saveDetails()}
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save Initiative
                  </button>
                </div>
              )}
            </fieldset>
          )}

          {tab === "updates" && !editingUpdate && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-slate-500">
                  Approved updates are kept as history. Editing one creates a new version for review.
                  {spent !== null && (
                    <span className="block font-semibold text-slate-700">
                      Spent so far: ₹{spent.toLocaleString("en-IN")} (paid expenses of this initiative)
                    </span>
                  )}
                </p>
                {canCreateUpdate && (
                  <button
                    onClick={() => startEdit()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#071527] text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Update
                  </button>
                )}
              </div>
              {loadingUpdates ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[#f97316]" />
                </div>
              ) : updates.length === 0 ? (
                <p className="py-10 text-center text-slate-400">No progress updates yet.</p>
              ) : (
                updates.map((u) => (
                  <div key={u._id} className={`p-4 rounded-xl border ${u.supersededAt ? "border-slate-100 opacity-60" : "border-slate-200"}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${UPDATE_TONE[u.status] || ""}`}>
                          {u.status}
                        </span>
                        <span className="font-bold text-[#071527]">
                          {new Date(u.periodFrom).toLocaleDateString("en-IN")} – {new Date(u.periodTo).toLocaleDateString("en-IN")}
                        </span>
                        <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                          <History className="w-3 h-3" /> v{u.version}
                          {u.supersededAt ? " · superseded" : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canCreateUpdate && !u.supersededAt && u.status !== "submitted" && (
                          <button onClick={() => startEdit(u)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">
                            {u.status === "approved" ? "Revise" : "Edit"}
                          </button>
                        )}
                        {canSubmit && (u.status === "draft" || u.status === "rejected") && (
                          <button
                            onClick={() => submitExisting(u)}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" /> Submit
                          </button>
                        )}
                        {canApprove && u.status === "submitted" && (
                          <>
                            <button
                              onClick={() => review(u, "approve")}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                            <button
                              onClick={() => review(u, "reject")}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3 h-3" /> Return
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                      <div>
                        <dt className="text-[10px] font-bold uppercase text-slate-400">Activities</dt>
                        <dd className="text-slate-700 whitespace-pre-line">{u.activities}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-bold uppercase text-slate-400">Outputs</dt>
                        <dd className="text-slate-700 whitespace-pre-line">{u.outputs || "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-bold uppercase text-slate-400">Outcomes</dt>
                        <dd className="text-slate-700 whitespace-pre-line">{u.outcomes || "—"}</dd>
                      </div>
                    </dl>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 empty:hidden">
                      {(
                        [
                          ["Planned", u.activitiesPlanned],
                          ["Targets and results", u.targetsResults],
                          ["Challenges", u.challenges],
                          ["Lessons learned", u.lessonsLearned],
                          ["Next steps", u.nextSteps],
                          ["How people were counted", u.countingMethod],
                        ] as const
                      )
                        .filter(([, text]) => text)
                        .map(([label, text]) => (
                          <div key={label}>
                            <dt className="text-[10px] font-bold uppercase text-slate-400">{label}</dt>
                            <dd className="text-slate-700 whitespace-pre-line">{text}</dd>
                          </div>
                        ))}
                    </dl>
                    <p className="text-[11px] text-slate-500 mt-2">
                      Spent in this period ₹{Number(u.spentRupees || 0).toLocaleString("en-IN")} · Reached {Number(u.beneficiariesReached || 0).toLocaleString("en-IN")} people
                      {typeof u.progressPct === "number" ? ` · ${u.progressPct}% complete` : ""}
                      {u.isPublic ? " · public" : " · internal"}
                      {u.reviewComments ? ` · reviewer: “${u.reviewComments}”` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "updates" && editingUpdate && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>Period From *</label>
                  <input type="date" className={input} value={editingUpdate.data.periodFrom} onChange={setU("periodFrom")} />
                </div>
                <div>
                  <label className={labelCls}>Period To *</label>
                  <input type="date" className={input} value={editingUpdate.data.periodTo} onChange={setU("periodTo")} />
                </div>
                <div>
                  <label className={labelCls}>People Reached</label>
                  <input type="number" min={0} className={input} value={editingUpdate.data.beneficiariesReached} onChange={setU("beneficiariesReached")} />
                </div>
                <div>
                  <label className={labelCls}>Progress %</label>
                  <input type="number" min={0} max={100} className={input} value={editingUpdate.data.progressPct} onChange={setU("progressPct")} />
                </div>
              </div>
              <div>
                <label className={labelCls}>How the people were counted</label>
                <input className={input} value={editingUpdate.data.countingMethod} onChange={setU("countingMethod")} placeholder="e.g. attendance register, each person once" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Activities planned for the period</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.activitiesPlanned} onChange={setU("activitiesPlanned")} />
                </div>
                <div>
                  <label className={labelCls}>Targets and results</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.targetsResults} onChange={setU("targetsResults")} placeholder="e.g. 3 camps planned, 2 held" />
                </div>
              </div>
              <div>
                <label className={labelCls}>Activities — what was done *</label>
                <textarea rows={3} className={input} value={editingUpdate.data.activities} onChange={setU("activities")} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Outputs — what it produced</label>
                  <textarea rows={3} className={input} value={editingUpdate.data.outputs} onChange={setU("outputs")} />
                </div>
                <div>
                  <label className={labelCls}>Outcomes — what changed</label>
                  <textarea rows={3} className={input} value={editingUpdate.data.outcomes} onChange={setU("outcomes")} />
                </div>
                <div>
                  <label className={labelCls}>Challenges</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.challenges} onChange={setU("challenges")} />
                </div>
                <div>
                  <label className={labelCls}>Lessons learned</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.lessonsLearned} onChange={setU("lessonsLearned")} />
                </div>
                <div>
                  <label className={labelCls}>Next Steps</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.nextSteps} onChange={setU("nextSteps")} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Location</label>
                  <input className={input} value={editingUpdate.data.location} onChange={setU("location")} />
                </div>
                <div>
                  <label className={labelCls}>Evidence links (one per line)</label>
                  <textarea rows={2} className={input} value={editingUpdate.data.evidenceUrls} onChange={setU("evidenceUrls")} />
                </div>
              </div>
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input type="checkbox" checked={editingUpdate.data.isPublic} onChange={setU("isPublic")} />
                Safe to show publicly once approved (contains no beneficiary personal data)
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button onClick={() => setEditingUpdate(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 cursor-pointer">
                  Cancel
                </button>
                <button onClick={() => saveUpdate(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <Save className="w-4 h-4" /> Save Draft
                </button>
                {canSubmit && (
                  <button onClick={() => saveUpdate(true)} className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Send className="w-4 h-4" /> Save &amp; Submit
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
