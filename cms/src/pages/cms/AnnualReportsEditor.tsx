import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, FileUp, ImagePlus, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import ReorderButtons, { moveItem } from "../../components/common/ReorderButtons";

/**
 * Annual Reports page (setting "annual_reports_data"): the list of reports with cover and PDF, and the
 * sidebar text. The figures ribbon on that page follows Site-wide › Impact Figures.
 */
interface Report {
  year: string;
  title: string;
  summary: string;
  cover: string;
  fileSize: string;
  pdfUrl: string;
}
interface Highlight {
  title: string;
  desc: string;
}

const input =
  "w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-[#f97316] outline-hidden disabled:opacity-60";
const blankReport = (): Report => ({ year: "", title: "", summary: "", cover: "", fileSize: "", pdfUrl: "" });
const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function AnnualReportsEditor({
  saved,
  canEdit,
  onSaved,
}: {
  saved?: Record<string, any>;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [reports, setReports] = useState<Report[]>([]);
  const [highlightsTitle, setHighlightsTitle] = useState("");
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [aboutTitle, setAboutTitle] = useState("");
  const [aboutText, setAboutText] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pending = useRef<{ index: number; kind: "cover" | "pdf" } | null>(null);

  useEffect(() => {
    setReports((saved?.reports || []).map((r: any) => ({ ...blankReport(), ...r })));
    setHighlightsTitle(saved?.sidebar?.highlightsTitle || "");
    setHighlights((saved?.sidebar?.highlights || []).map((h: any) => ({ title: h.title || "", desc: h.desc || "" })));
    setAboutTitle(saved?.sidebar?.aboutTitle || "");
    setAboutText(saved?.sidebar?.aboutText || "");
  }, [saved]);

  const update = (i: number, patch: Partial<Report>) =>
    setReports((list) => list.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const pick = (index: number, kind: "cover" | "pdf") => {
    pending.current = { index, kind };
    if (fileRef.current) {
      fileRef.current.accept = kind === "pdf" ? "application/pdf" : "image/jpeg,image/png,image/webp";
      fileRef.current.click();
    }
  };

  const upload = async (file: File) => {
    const target = pending.current;
    if (!target) return;
    const limitMb = target.kind === "pdf" ? 15 : 5;
    if (file.size > limitMb * 1024 * 1024) {
      toast.error(`Please choose a file under ${limitMb} MB.`);
      return;
    }
    setUploading(`${target.index}-${target.kind}`);
    try {
      const res = await api.uploadSingleFile(file);
      const url = res?.file?.url;
      if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
      update(target.index, target.kind === "pdf" ? { pdfUrl: url, fileSize: sizeLabel(file.size) } : { cover: url });
      toast.success("Uploaded. Click Save annual reports to publish it.");
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    const clean = reports.filter((r) => r.year.trim() || r.title.trim());
    if (clean.some((r) => !r.year.trim() || !r.title.trim())) {
      toast.error("Each report needs a year and a title.");
      return;
    }
    setSaving(true);
    try {
      const res = await api.updateSetting("annual_reports_data", {
        ...(saved || {}),
        reports: clean,
        sidebar: {
          ...(saved?.sidebar || {}),
          highlightsTitle: highlightsTitle.trim(),
          highlights: highlights.filter((h) => h.title.trim()),
          aboutTitle: aboutTitle.trim(),
          aboutText: aboutText.trim(),
        },
      });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Annual reports saved. The website shows them within a few minutes.");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Annual reports</h2>
        <p className="text-[11px] text-slate-500">
          The first report is shown first on the website. The figures ribbon on this page follows Site-wide › Impact Figures.
        </p>
      </div>
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />

      <fieldset disabled={!canEdit} className="space-y-3">
        {reports.map((r, i) => (
          <div key={i} className="border border-slate-200 rounded-xl p-3 grid grid-cols-1 md:grid-cols-[96px_1fr_auto] gap-3">
            <button
              type="button"
              onClick={() => pick(i, "cover")}
              className="w-24 h-32 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden cursor-pointer"
              title="Upload cover image"
            >
              {uploading === `${i}-cover` ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
              ) : r.cover ? (
                <img src={r.cover} alt="" className="w-full h-full object-cover" />
              ) : (
                <ImagePlus className="w-5 h-5 text-slate-400" />
              )}
            </button>
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input className={input} placeholder="Year, e.g. 2024-25" value={r.year} onChange={(e) => update(i, { year: e.target.value })} />
                <input className={`${input} sm:col-span-2`} placeholder="Title" value={r.title} onChange={(e) => update(i, { title: e.target.value })} />
              </div>
              <textarea rows={2} className={input} placeholder="Short summary" value={r.summary} onChange={(e) => update(i, { summary: e.target.value })} />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => pick(i, "pdf")}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  {uploading === `${i}-pdf` ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileUp className="w-3 h-3" />}
                  {r.pdfUrl ? "Replace PDF" : "Upload PDF"}
                </button>
                {r.pdfUrl && (
                  <a href={r.pdfUrl} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> Open PDF {r.fileSize && `(${r.fileSize})`}
                  </a>
                )}
              </div>
            </div>
            <div className="flex md:flex-col items-center gap-1">
              <ReorderButtons index={i} count={reports.length} onMove={(d) => setReports((l) => moveItem(l, i, d))} />
              <button
                type="button"
                title="Remove report"
                onClick={() => setReports((l) => l.filter((_, idx) => idx !== i))}
                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setReports((l) => [blankReport(), ...l])}
          className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add report (at the top)
        </button>

        <div className="border-t border-slate-100 pt-3 space-y-2">
          <h3 className="text-xs font-bold text-slate-700">Side panel</h3>
          <input className={input} placeholder="Highlights heading" value={highlightsTitle} onChange={(e) => setHighlightsTitle(e.target.value)} />
          {highlights.map((h, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className={input} placeholder="Highlight" value={h.title} onChange={(e) => setHighlights((l) => l.map((x, idx) => (idx === i ? { ...x, title: e.target.value } : x)))} />
              <input className={input} placeholder="Description" value={h.desc} onChange={(e) => setHighlights((l) => l.map((x, idx) => (idx === i ? { ...x, desc: e.target.value } : x)))} />
              <ReorderButtons index={i} count={highlights.length} onMove={(d) => setHighlights((l) => moveItem(l, i, d))} />
              <button type="button" onClick={() => setHighlights((l) => l.filter((_, idx) => idx !== i))} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setHighlights((l) => [...l, { title: "", desc: "" }])} className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add highlight
          </button>
          <input className={input} placeholder="About heading" value={aboutTitle} onChange={(e) => setAboutTitle(e.target.value)} />
          <textarea rows={3} className={input} placeholder="About text" value={aboutText} onChange={(e) => setAboutText(e.target.value)} />
        </div>
      </fieldset>

      {canEdit && (
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#f97316] hover:bg-[#ea580c] disabled:opacity-40 text-white text-xs font-bold"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save annual reports
          </button>
        </div>
      )}
    </section>
  );
}
