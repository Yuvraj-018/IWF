import { useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, FileUp, ListPlus, Loader2, Plus, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import ReorderButtons, { moveItem } from "../../components/common/ReorderButtons";

/**
 * The detailed parts of a patient appeal: story, cost breakdown, verification documents
 * (with uploads) and the case progress timeline from registration to closure.
 */
export type CaseDocument = {
  label: string;
  type: string;
  verified: boolean;
  fileUrl?: string;
  public?: boolean;
};
export type CaseUpdate = {
  date: string;
  title: string;
  text: string;
  type: string;
  status: "done" | "current" | "upcoming";
};
export type CostItem = { label: string; amount: number };

export interface CaseDetails {
  diagnosis: string;
  hospitalAddress: string;
  ward: string;
  donorsCount: number;
  status: string;
  verificationId: string;
  verifiedBy: string;
  verificationDate: string;
  story: string[];
  costBreakdown: CostItem[];
  documents: CaseDocument[];
  updates: CaseUpdate[];
}

export const DOCUMENT_TYPES = [
  { value: "medical", label: "Medical report" },
  { value: "prescription", label: "Prescription / estimate" },
  { value: "admission", label: "Hospital admission" },
  { value: "identity", label: "Identity proof" },
  { value: "income", label: "Income certificate" },
  { value: "other", label: "Other" },
];

export const STAGE_TYPES = [
  { value: "registered", label: "Case registered" },
  { value: "verification", label: "Verification" },
  { value: "funding", label: "Fundraising" },
  { value: "admission", label: "Hospital admission" },
  { value: "surgery", label: "Surgery" },
  { value: "treatment", label: "Treatment" },
  { value: "progress", label: "Progress update" },
  { value: "discharge", label: "Discharge" },
  { value: "closed", label: "Case closed" },
];

/** A full case journey, start to finish, that staff fill in as the case moves. */
export function standardTimeline(admissionDate?: string): CaseUpdate[] {
  const today = new Date().toISOString().split("T")[0];
  return [
    { type: "registered", title: "Case registered", text: "Family's request for help received by the ISLAH field team.", date: today, status: "done" },
    { type: "verification", title: "Case verified", text: "Field visit, medical records and income documents checked by the ISLAH team.", date: today, status: "done" },
    { type: "funding", title: "Fundraising opened", text: "Appeal published for public support.", date: today, status: "current" },
    { type: "admission", title: "Hospital admission", text: "", date: admissionDate || "", status: admissionDate ? "done" : "upcoming" },
    { type: "treatment", title: "Treatment / surgery", text: "", date: "", status: "upcoming" },
    { type: "progress", title: "Recovery update", text: "", date: "", status: "upcoming" },
    { type: "discharge", title: "Discharged from hospital", text: "", date: "", status: "upcoming" },
    { type: "closed", title: "Case closed", text: "Final bills settled and accounts shared with donors.", date: "", status: "upcoming" },
  ];
}

const input =
  "w-full p-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:border-rose-500 outline-none";
const label = "block text-slate-700 font-bold mb-1 text-xs";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-slate-200 pt-4 space-y-3">
      <div>
        <h4 className="text-sm font-extrabold text-[#071527]">{title}</h4>
        {hint && <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default function PatientCaseDetails({
  value,
  onChange,
  admissionDate,
}: {
  value: CaseDetails;
  onChange: (patch: Partial<CaseDetails>) => void;
  admissionDate?: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadIndex = useRef<number>(-1);
  const [uploading, setUploading] = useState<number | null>(null);

  const setDoc = (i: number, patch: Partial<CaseDocument>) =>
    onChange({ documents: value.documents.map((d, idx) => (idx === i ? { ...d, ...patch } : d)) });
  const setUpdate = (i: number, patch: Partial<CaseUpdate>) =>
    onChange({ updates: value.updates.map((u, idx) => (idx === i ? { ...u, ...patch } : u)) });
  const setCost = (i: number, patch: Partial<CostItem>) =>
    onChange({ costBreakdown: value.costBreakdown.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) });
  const costTotal = value.costBreakdown.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  const uploadDocument = async (file: File) => {
    const i = uploadIndex.current;
    if (i < 0) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Please choose a file under 10 MB.");
      return;
    }
    setUploading(i);
    try {
      const res = await api.uploadSingleFile(file);
      const url = res?.file?.url;
      if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
      setDoc(i, { fileUrl: url, verified: true });
      toast.success("Document uploaded. Click Update Appeal to save.");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void uploadDocument(f);
        }}
      />

      {/* Medical & hospital details */}
      <Section title="Medical & hospital details">
        <div>
          <label className={label}>Diagnosis in simple words</label>
          <textarea
            rows={2}
            className={input}
            value={value.diagnosis}
            onChange={(e) => onChange({ diagnosis: e.target.value })}
            placeholder="Explain the illness so a donor can understand it"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Hospital address</label>
            <input className={input} value={value.hospitalAddress} onChange={(e) => onChange({ hospitalAddress: e.target.value })} />
          </div>
          <div>
            <label className={label}>Ward / bed</label>
            <input className={input} value={value.ward} onChange={(e) => onChange({ ward: e.target.value })} placeholder="e.g. ICU Ward 3" />
          </div>
        </div>
      </Section>

      {/* Story */}
      <Section title="Patient story" hint="Each box is one paragraph on the website, in this order.">
        {value.story.map((para, i) => (
          <div key={i} className="flex gap-2 items-start">
            <textarea
              rows={3}
              className={input}
              value={para}
              onChange={(e) => onChange({ story: value.story.map((p, idx) => (idx === i ? e.target.value : p)) })}
            />
            <div className="flex flex-col items-center gap-1">
              <ReorderButtons index={i} count={value.story.length} onMove={(d) => onChange({ story: moveItem(value.story, i, d) })} />
              <button type="button" title="Remove paragraph" onClick={() => onChange({ story: value.story.filter((_, idx) => idx !== i) })} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => onChange({ story: [...value.story, ""] })} className="text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add paragraph
        </button>
      </Section>

      {/* Cost breakdown */}
      <Section title="Treatment cost breakdown" hint="Shown in the cost estimate box. The total should match the target amount.">
        {value.costBreakdown.map((c, i) => (
          <div key={i} className="flex gap-2 items-center">
            <input className={input} placeholder="e.g. Surgery charges" value={c.label} onChange={(e) => setCost(i, { label: e.target.value })} />
            <input type="number" min={0} className={`${input} max-w-[140px]`} placeholder="₹" value={c.amount || ""} onChange={(e) => setCost(i, { amount: Number(e.target.value) })} />
            <ReorderButtons index={i} count={value.costBreakdown.length} onMove={(d) => onChange({ costBreakdown: moveItem(value.costBreakdown, i, d) })} />
            <button type="button" title="Remove" onClick={() => onChange({ costBreakdown: value.costBreakdown.filter((_, idx) => idx !== i) })} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => onChange({ costBreakdown: [...value.costBreakdown, { label: "", amount: 0 }] })} className="text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add cost item
          </button>
          {value.costBreakdown.length > 0 && (
            <span className="text-[11px] font-bold text-slate-600">Total: ₹{costTotal.toLocaleString("en-IN")}</span>
          )}
        </div>
      </Section>

      {/* Verification */}
      <Section title="Verification & documents" hint="Shown under “Transparency & Verification”. Uploaded files stay private unless you tick “Show file on website”.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={label}>Case reference</label>
            <input className={input} value={value.verificationId} onChange={(e) => onChange({ verificationId: e.target.value })} />
          </div>
          <div>
            <label className={label}>Verified by</label>
            <input className={input} value={value.verifiedBy} onChange={(e) => onChange({ verifiedBy: e.target.value })} />
          </div>
          <div>
            <label className={label}>Verification date</label>
            <input type="date" className={input} value={value.verificationDate} onChange={(e) => onChange({ verificationDate: e.target.value })} />
          </div>
        </div>

        {value.documents.map((d, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
            <div className="flex gap-2 items-center">
              <input className={input} placeholder="e.g. AIIMS discharge summary" value={d.label} onChange={(e) => setDoc(i, { label: e.target.value })} />
              <select className={`${input} max-w-[170px]`} value={d.type} onChange={(e) => setDoc(i, { type: e.target.value })}>
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
              <ReorderButtons index={i} count={value.documents.length} onMove={(dl) => onChange({ documents: moveItem(value.documents, i, dl) })} />
              <button type="button" title="Remove document" onClick={() => onChange({ documents: value.documents.filter((_, idx) => idx !== i) })} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <button
                type="button"
                disabled={uploading === i}
                onClick={() => {
                  uploadIndex.current = i;
                  fileInput.current?.click();
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:border-rose-400 flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {uploading === i ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileUp className="w-3 h-3" />}
                {d.fileUrl ? "Replace file" : "Upload file (PDF / photo)"}
              </button>
              {d.fileUrl && (
                <>
                  <a href={d.fileUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> Open
                  </a>
                  <button type="button" onClick={() => setDoc(i, { fileUrl: "", public: false })} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    Remove file
                  </button>
                </>
              )}
              <label className="flex items-center gap-1 text-slate-700 cursor-pointer">
                <input type="checkbox" checked={d.verified} onChange={(e) => setDoc(i, { verified: e.target.checked })} />
                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Verified
              </label>
              {d.fileUrl && (
                <label className="flex items-center gap-1 text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={!!d.public} onChange={(e) => setDoc(i, { public: e.target.checked })} />
                  Show file on website
                </label>
              )}
            </div>
          </div>
        ))}
        <button type="button" onClick={() => onChange({ documents: [...value.documents, { label: "", type: "medical", verified: true }] })} className="text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add document
        </button>
      </Section>

      {/* Timeline */}
      <Section
        title="Case progress timeline"
        hint="From registration to case closed. Mark each step Done, Now or Upcoming; upcoming steps show greyed on the website."
      >
        {value.updates.length === 0 && (
          <button
            type="button"
            onClick={() => onChange({ updates: standardTimeline(admissionDate) })}
            className="w-full p-3 rounded-xl border-2 border-dashed border-rose-200 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ListPlus className="w-4 h-4" /> Start with the standard steps (registered → verified → … → case closed)
          </button>
        )}
        {value.updates.map((u, i) => (
          <div key={i} className="rounded-xl border border-slate-200 p-3 space-y-2" style={{ borderLeft: `4px solid ${u.status === "done" ? "#059669" : u.status === "current" ? "#f97316" : "#cbd5e1"}` }}>
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-[10px] font-black text-slate-400 w-5">{i + 1}.</span>
              <select className={`${input} max-w-[160px]`} value={u.type} onChange={(e) => setUpdate(i, { type: e.target.value })}>
                {STAGE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
              <input type="date" className={`${input} max-w-[150px]`} value={u.date ? u.date.split("T")[0] : ""} onChange={(e) => setUpdate(i, { date: e.target.value })} />
              <div className="flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-bold">
                {(["done", "current", "upcoming"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setUpdate(i, { status: s })}
                    className={`px-2 py-1.5 cursor-pointer ${u.status === s ? (s === "done" ? "bg-emerald-600 text-white" : s === "current" ? "bg-orange-500 text-white" : "bg-slate-500 text-white") : "bg-white text-slate-600"}`}
                  >
                    {s === "done" ? "Done" : s === "current" ? "Now" : "Upcoming"}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex items-center">
                <ReorderButtons index={i} count={value.updates.length} onMove={(d) => onChange({ updates: moveItem(value.updates, i, d) })} />
                <button type="button" title="Remove step" onClick={() => onChange({ updates: value.updates.filter((_, idx) => idx !== i) })} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <input className={input} placeholder="Step title" value={u.title} onChange={(e) => setUpdate(i, { title: e.target.value })} />
            <textarea rows={2} className={input} placeholder="What happened (shown to donors)" value={u.text} onChange={(e) => setUpdate(i, { text: e.target.value })} />
          </div>
        ))}
        {value.updates.length > 0 && (
          <button
            type="button"
            onClick={() => onChange({ updates: [...value.updates, { type: "progress", title: "", text: "", date: new Date().toISOString().split("T")[0], status: "done" }] })}
            className="text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add step
          </button>
        )}
      </Section>
    </div>
  );
}
