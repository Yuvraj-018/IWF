import { useRef, useState } from "react";
import { FileUp, ImagePlus, Loader2 } from "lucide-react";

/**
 * Separate "PDF" and "photo" upload buttons.
 * Android Chrome can open only Camera / Photos when one input accepts both kinds, so PDFs could not be
 * picked on a phone. An input that accepts documents only opens the phone's file browser.
 */
export default function FilePickButtons({
  onFile,
  replace,
  disabled,
  allowWord,
  pdfOnly,
}: {
  onFile: (file: File) => Promise<void> | void;
  /** A file is already there: the buttons say "Replace". */
  replace?: boolean;
  disabled?: boolean;
  /** Also accept .doc / .docx. */
  allowWord?: boolean;
  /** No photo button. */
  pdfOnly?: boolean;
}) {
  const docRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const verb = replace ? "Replace with" : "Upload";

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      await onFile(file);
    } finally {
      setBusy(false);
    }
  };

  const btn =
    "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#f97316] text-[11px] font-bold text-slate-700 cursor-pointer disabled:opacity-50";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <input
        ref={docRef}
        type="file"
        accept={allowWord ? "application/pdf,.pdf,.doc,.docx" : "application/pdf"}
        className="hidden"
        onChange={pick}
      />
      <input ref={photoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} />
      <button type="button" disabled={disabled || busy} onClick={() => docRef.current?.click()} className={btn}>
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileUp className="w-3 h-3" />} {verb}{" "}
        {allowWord ? "PDF / Word" : "PDF"}
      </button>
      {!pdfOnly && (
        <button type="button" disabled={disabled || busy} onClick={() => photoRef.current?.click()} className={btn}>
          <ImagePlus className="w-3 h-3" /> {verb} photo
        </button>
      )}
    </span>
  );
}
