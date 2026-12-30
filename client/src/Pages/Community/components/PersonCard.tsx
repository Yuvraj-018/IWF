import { useEffect } from "react";
import {
  ArrowRight,
  Award,
  Building2,
  GraduationCap,
  Handshake,
  Heart,
  Loader2,
  MapPin,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import type { CommunityPerson, CommunityRole } from "@/services/communityService";

const ROLE: Record<CommunityRole, { label: string; icon: typeof User; cls: string }> = {
  member: { label: "Member", icon: ShieldCheck, cls: "bg-[#e6f0fa] text-[#0f3b68] border-[#cbe0f5]" },
  donor: { label: "Donor", icon: Heart, cls: "bg-[#fef3d6] text-amber-600 border-[#fde68a]" },
  partner: { label: "Partner", icon: Building2, cls: "bg-[#e1f0fa] text-[#1d6fad] border-[#bae0fd]" },
  volunteer: { label: "Volunteer", icon: Handshake, cls: "bg-[#f0ebf8] text-violet-600 border-[#e2d5f5]" },
  mentor: { label: "Mentor", icon: GraduationCap, cls: "bg-[#f0ebf8] text-violet-600 border-[#e2d5f5]" },
};

const CARD_NAME: Record<string, string> = {
  Blue: "Community Member",
  Yellow: "Contributing Member",
  Green: "Patron Member",
  Orange: "Organisation Member",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const yearOf = (iso?: string) => (iso ? String(new Date(iso).getFullYear()) : "");
const monthOf = (ym?: string) => {
  const [year, month] = (ym || "").split("-").map(Number);
  return year && month
    ? new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : "";
};

export const cardLabel = (category: string) => CARD_NAME[category] || `${category} Member`;
export const donorLabel = (p: CommunityPerson) => (p.donor?.level ? `${p.donor.level} Donor` : "Donor");

/** Text the search boxes look in. */
export function matchesSearch(p: CommunityPerson, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    p.name,
    p.title,
    p.category,
    p.bio,
    p.location,
    p.member?.memberNo,
    p.member && cardLabel(p.member.category),
    p.donor && donorLabel(p),
    ...(p.donor?.causes ?? []),
    ...(p.service?.areas ?? []),
  ].some((s) => s?.toLowerCase().includes(q));
}

function RoleBadges({ person }: { person: CommunityPerson }) {
  return (
    <span className="flex flex-wrap gap-1">
      {person.roles.map((r) => {
        const { label, icon: Icon, cls } = ROLE[r];
        return (
          <span key={r} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[13px] font-bold ${cls}`}>
            <Icon className="w-3 h-3" /> {label}
          </span>
        );
      })}
    </span>
  );
}

function Avatar({ person, className }: { person: CommunityPerson; className: string }) {
  if (person.avatar) {
    return (
      <img
        src={person.avatar}
        alt=""
        loading="lazy"
        className={`${className} bg-white border border-slate-200 ${person.organisation || person.roles.includes("partner") ? "object-contain p-1" : "object-cover"}`}
      />
    );
  }
  const Icon = person.anonymous ? User : null;
  return (
    <div className={`${className} bg-gradient-to-br from-[#0B2238] to-[#1c558c] text-white flex items-center justify-center font-bold text-sm`}>
      {Icon ? (
        <Icon className="w-5 h-5" />
      ) : (
        person.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")
          .toUpperCase()
      )}
    </div>
  );
}

const SERVICE = [
  { role: "volunteer", label: "Volunteer", areas: "Volunteering areas", icon: Handshake },
  { role: "mentor", label: "Mentor", areas: "Mentorship areas", icon: GraduationCap },
] as const;

/** Volunteer and mentor each on their own, so someone who is both shows both. */
const servicesOf = (p: CommunityPerson) =>
  SERVICE.filter(({ role }) => p.service && p.roles.includes(role)).map((s) => ({ ...s, record: p.service![s.role] ?? p.service! }));

/** Short facts under the name: only what the records hold. */
function facts(p: CommunityPerson) {
  return [
    ...(p.title ? [{ icon: User, text: p.title }] : []),
    ...(p.member ? [{ icon: ShieldCheck, text: cardLabel(p.member.category) }] : []),
    ...(p.donor
      ? [{ icon: Award, text: [p.donor.level && donorLabel(p), plural(p.donor.donations, "donation")].filter(Boolean).join(" · ") }]
      : []),
    ...servicesOf(p).map(({ label, icon, record }) => ({
      icon,
      text: record.areas.length ? `${label} · ${record.areas.join(", ")}` : `${label} since ${yearOf(record.since)}`,
    })),
    ...(!p.member && !p.donor && p.category ? [{ icon: Building2, text: p.category }] : []),
    ...(p.location ? [{ icon: MapPin, text: p.location }] : []),
  ];
}

export function PersonCard({ person, onOpen }: { person: CommunityPerson; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full h-full text-start bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs hover:shadow-md hover:border-[#1c558c]/40 transition flex flex-col group cursor-pointer"
    >
      <span className="flex items-start gap-3">
        <Avatar person={person} className="w-12 h-12 rounded-xl shrink-0" />
        <span className="min-w-0 space-y-1.5">
          <span className="block text-sm font-bold text-[#0B2238] group-hover:text-[#1c558c] leading-snug break-words">
            {person.name}
          </span>
          <RoleBadges person={person} />
        </span>
      </span>
      <span className="block mt-3 space-y-1.5 text-xs text-slate-600">
        {facts(person).map(({ icon: Icon, text }) => (
          <span key={text} className="flex items-center gap-1.5">
            <Icon className="w-3.5 h-3.5 text-[#1c558c] shrink-0" />
            <span className="truncate">{text}</span>
          </span>
        ))}
      </span>
      {!person.anonymous && (
        <span className="mt-auto pt-3 text-xs font-bold text-[#071527] group-hover:text-[#1c558c] inline-flex items-center gap-1">
          View profile <ArrowRight className="w-3.5 h-3.5" />
        </span>
      )}
    </button>
  );
}

/** Loading, failed or empty message in place of the cards. */
export function DirectoryNotice({
  loading,
  failed,
  filtered,
  empty,
  action,
}: {
  loading: boolean;
  failed: boolean;
  filtered: boolean;
  empty: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 text-sm text-slate-600">
      {loading ? (
        <span className="inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </span>
      ) : failed ? (
        "The list could not be loaded. Please refresh the page."
      ) : filtered ? (
        "No one matches your search or filters."
      ) : (
        <>
          <p>{empty}</p>
          {action && <div className="pt-4">{action}</div>}
        </>
      )}
    </div>
  );
}

export function PersonDetails({ person, onClose }: { person: CommunityPerson; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { member, donor } = person;
  const rows: [string, string][] = (
    [
      ["Role", person.title],
      ["Area", !member && !donor ? person.category : ""],
      ["Website", person.website],
      ["Location", person.location],
      ["Membership", member && cardLabel(member.category)],
      ["Membership ID", member?.memberNo],
      ["Member since", yearOf(member?.since)],
      ["Valid till", monthOf(member?.validTill)],
      ["Recognition", donor?.level && donorLabel(person)],
      ["Donations", donor && String(donor.donations)],
      ["Supporting since", yearOf(donor?.since)],
      ["Supports", donor?.causes.join(", ")],
      ...servicesOf(person).flatMap(({ label, areas, record }) => [
        [`${label} since`, yearOf(record.since)],
        [areas, record.areas.join(", ")],
      ]),
    ] as [string, string | undefined][]
  ).filter((r): r is [string, string] => Boolean(r[1]));

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={person.name}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 p-5 border-b border-slate-100">
          <Avatar person={person} className="w-14 h-14 rounded-xl shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 data-personal className="text-lg font-bold text-[#071527] leading-snug break-words">{person.name}</h3>
            <RoleBadges person={person} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          {person.anonymous && (
            <p className="text-sm text-slate-600">This supporter chose not to share their name or details.</p>
          )}
          {person.bio && <p className="text-sm text-slate-600 leading-relaxed">{person.bio}</p>}
          {rows.length > 0 && (
            <dl className="text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2 border-b border-slate-100 last:border-0">
                  <dt className="text-slate-500 shrink-0">{label}</dt>
                  <dd data-personal className="font-medium text-slate-800 text-end break-words min-w-0">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}

