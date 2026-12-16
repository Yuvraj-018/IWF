import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { getClientUrl } from "../../services/config";

/** Logos bundled with the website ("/partners/x.svg") are previewed from the website itself. */
const previewUrl = (url: string) => (url.startsWith("/") ? `${getClientUrl()}${url}` : url);

/**
 * "Our Partners" logo strip on the Home page (setting "home_partners").
 * Each partner shows its uploaded logo; without one, its short name is shown in a tinted box.
 */
export interface Partner {
  id: string;
  name: string;
  short: string;
  type: string;
  website: string;
  logoUrl: string;
}

const newId = () => Math.random().toString(36).slice(2, 10);
const blank = (): Partner => ({ id: newId(), name: "", short: "", type: "", website: "", logoUrl: "" });
const input =
  "w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:border-[#f97316] outline-hidden";

export default function PartnersEditor({
  saved,
  canEdit,
  canUpload,
  onSaved,
}: {
  saved?: { partners?: Partner[] };
  canEdit: boolean;
  canUpload: boolean;
  onSaved: () => void;
}) {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string>("");

  useEffect(() => {
    setPartners((saved?.partners || []).map((p) => ({ ...blank(), ...p })));
  }, [saved]);

  const update = (id: string, patch: Partial<Partner>) =>
    setPartners((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const move = (i: number, d: number) =>
    setPartners((list) => {
      const next = [...list];
      const j = i + d;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = async (list = partners) => {
    const clean = list.filter((p) => p.name.trim());
    setSaving(true);
    try {
      const res = await api.updateSetting("home_partners", { partners: clean });
      if (!res?.success) throw new Error(res?.message || "Could not save");
      toast.success("Partners saved. The Home page updates within a minute.");
      onSaved();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const onFile = async (file: File) => {
    const id = uploadFor.current;
    const partner = partners.find((p) => p.id === id);
    if (!partner) return;
    setUploading(id);
    try {
      const fd = new FormData();
      fd.append("key", `partner-logo-${id}`);
      fd.append("title", `${partner.name || "Partner"} logo`);
      fd.append("category", "partners");
      fd.append("mediaType", "photo");
      fd.append("altText", `${partner.name} logo`);
      fd.append("file", file);
      const res = await api.uploadMedia(fd);
      const url = res?.data?.url;
      if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
      const next = partners.map((p) => (p.id === id ? { ...p, logoUrl: url } : p));
      setPartners(next);
      await save(next);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void onFile(f);
        }}
      />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#071527]">Our Partners (logo strip)</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            List only organisations you actually work with. Upload each partner's logo (PNG with a transparent or white
            background works best). Partners without a logo show their short name.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => save()}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#f97316] hover:bg-[#ea580c] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save partners
          </button>
        )}
      </div>

      {partners.length === 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
          No partners saved yet, so the Home page hides the partners section. Add your partners here and it will
          show only those.
        </p>
      )}

      <div className="space-y-2">
        {partners.map((p, i) => (
          <div key={p.id} className="border border-slate-200 rounded-xl p-3 flex flex-col md:flex-row gap-3 md:items-center">
            <div className="w-24 h-14 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
              {p.logoUrl ? (
                <img src={previewUrl(p.logoUrl)} alt={`${p.name} logo`} className="max-w-full max-h-full object-contain p-1" />
              ) : (
                <span className="text-xs font-black text-slate-500">{p.short || "Logo"}</span>
              )}
            </div>
            <fieldset disabled={!canEdit} className="grid grid-cols-1 sm:grid-cols-4 gap-2 flex-1">
              <input className={input} placeholder="Partner name" value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} />
              <input className={input} placeholder="Short name (no logo)" value={p.short} onChange={(e) => update(p.id, { short: e.target.value })} />
              <input className={input} placeholder="Area of work" value={p.type} onChange={(e) => update(p.id, { type: e.target.value })} />
              <input className={input} placeholder="Website (optional)" value={p.website} onChange={(e) => update(p.id, { website: e.target.value })} />
            </fieldset>
            {canEdit && (
              <div className="flex items-center gap-1 shrink-0">
                {canUpload && (
                  <button
                    type="button"
                    title={p.logoUrl ? "Replace logo" : "Upload logo"}
                    disabled={!p.name.trim() || uploading === p.id}
                    onClick={() => {
                      uploadFor.current = p.id;
                      fileRef.current?.click();
                    }}
                    className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    {uploading === p.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImagePlus className="w-3 h-3" />}
                    {p.logoUrl ? "Replace" : "Logo"}
                  </button>
                )}
                {p.logoUrl && (
                  <button type="button" onClick={() => update(p.id, { logoUrl: "" })} className="px-2 py-1.5 text-[11px] text-slate-500 hover:text-rose-600 cursor-pointer">
                    Remove logo
                  </button>
                )}
                <button type="button" title="Move up" onClick={() => move(i, -1)} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button type="button" title="Move down" onClick={() => move(i, 1)} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button type="button" title="Remove partner" onClick={() => setPartners((l) => l.filter((x) => x.id !== p.id))} className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            )}
          </div>
        ))}
      </div>
      {canEdit && (
        <button
          type="button"
          onClick={() => setPartners((l) => [...l, blank()])}
          className="text-xs font-bold text-[#f97316] flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add partner
        </button>
      )}
    </div>
  );
}
