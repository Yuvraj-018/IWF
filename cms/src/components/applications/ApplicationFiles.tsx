import { Download, FileText, Image as ImageIcon } from "lucide-react";

/** What each upload on the website forms is. Keep in step with the file fields in client/src/components/forms. */
const LABELS: Record<string, string> = {
  cv: "CV / Resume",
  resume: "CV / Resume",
  supportingDoc: "CV / Portfolio / Certificates",
  photo: "Photo",
  certificates: "Certificates / Portfolio",
  idProof: "Identity proof",
  orgLogo: "Organisation logo",
  logoFile: "Organisation logo",
  docProfile: "Organisation profile",
  docRegistration: "Registration / Credentials",
  docCsr: "CSR profile / Funding guidelines",
  docAuthorisation: "Letter of interest / Authorisation",
};
const isImage = (name: string) => /\.(jpe?g|png|webp|gif|heic)$/i.test(name);
const labelOf = (key: string) =>
  LABELS[key] || key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

/** Every file the applicant uploaded, each under its own name: a photo is never shown as the resume. */
export default function ApplicationFiles({ item, linkFor }: { item: any; linkFor: (url: string) => string }) {
  const documents = Object.entries((item.formData?.documents || {}) as Record<string, any>).filter(([, d]) => d?.url);
  const resumeUrl = item.resumeUrl || item.formData?.cvFileUrl || item.formData?.resume?.url;
  const files = documents.map(([key, d]) => ({ key, label: labelOf(key), name: String(d.name || ""), url: String(d.url) }));
  // Job applications keep the resume outside the documents.
  if (resumeUrl && !files.some((f) => f.url === resumeUrl)) {
    files.unshift({
      key: "main-resume",
      label: LABELS.resume,
      name: item.formData?.resume?.name || item.formData?.cvFileName || "",
      url: resumeUrl,
    });
  }
  if (!files.length) return null;
  return (
    <ul className="pt-1 flex flex-wrap gap-2" aria-label="Uploaded files">
      {files.map((f) => {
        const Icon = isImage(f.name || f.url) ? ImageIcon : FileText;
        return (
          <li key={f.key} className="max-w-full">
            <a
              href={linkFor(f.url)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-2 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-xs border border-orange-200 transition"
            >
              <Icon className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span className="font-bold text-orange-700 shrink-0">{f.label}</span>
              {f.name && <span className="text-slate-600 truncate">{f.name}</span>}
              <Download className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
