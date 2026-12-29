import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Info, Loader2 } from "lucide-react";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { removeMyPhoto, uploadMyPhoto } from "@/services/memberService";

const SIZE = 600;

/** A square JPEG of the middle of the picture, so a large phone photo uploads quickly. */
async function squarePhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(SIZE, side);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Faces sit above the middle of a portrait photo.
    const top = (img.naturalHeight - side) * 0.3;
    ctx.drawImage(img, (img.naturalWidth - side) / 2, top, side, side, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("empty"))), "image/jpeg", 0.88),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** The person's photo, or their initials. With `onUpdated` it can be changed. */
export function ProfilePhoto({ name, photoUrl, onUpdated }: { name: string; photoUrl?: string; onUpdated?: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState("");
  const shown = photoUrl && photoUrl !== broken ? photoUrl : "";

  const run = async (work: () => Promise<{ success: boolean; message: string }>) => {
    setBusy(true);
    try {
      const res = await work();
      if (!res.success) throw new Error(res.message);
      toast.success(res.message);
      onUpdated?.();
    } catch (e: any) {
      toast.error(e?.message || "Could not save the photo. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (file?: File) => {
    if (!file) return;
    const photo = await squarePhoto(file).catch(() => null);
    if (!photo) {
      toast.error("This file could not be opened. Please choose a JPG, PNG or WebP photo.");
      return;
    }
    await run(() => uploadMyPhoto(photo));
  };

  const picture = (
    <span className="w-14 h-14 rounded-full bg-[#0b1f3b] text-white flex items-center justify-center text-lg font-bold shrink-0 overflow-hidden">
      {shown ? (
        <img src={shown} alt={`Photo of ${name}`} className="w-full h-full object-cover" onError={() => setBroken(shown)} />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
  if (!onUpdated) return picture;

  return (
    <div className="flex items-center gap-4">
      {picture}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => picker.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            {photoUrl ? "Change photo" : "Upload photo"}
          </button>
          {photoUrl && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(removeMyPhoto)}
              className="text-xs font-semibold text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-60"
            >
              Remove
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          JPG, PNG or WebP. Shown in your account, on the community pages where you are Public, and on your next
          membership card. A photo added to a form later does not replace it.
        </p>
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Profile photo"
        className="hidden"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Issued documents never change with the profile; whoever needs a correction contacts the office. */
export function IssuedDocumentsNote() {
  const { org } = useSiteSettings();
  return (
    <p className="flex gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 leading-relaxed">
      <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
      <span>
        Receipts, membership cards and certificates already issued keep the details they were issued with. Changes to your
        profile do not alter them. To correct an older document, please email{" "}
        <a href={`mailto:${org.email}`} className="font-semibold text-[#1c558c] hover:underline break-all">
          {org.email}
        </a>{" "}
        or call or message us at{" "}
        <a href={`tel:${org.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-[#1c558c] hover:underline whitespace-nowrap">
          {org.phone}
        </a>
        .
      </span>
    </p>
  );
}
