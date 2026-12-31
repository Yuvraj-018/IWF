import { PasswordInput } from "@/components/forms/PasswordInput";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { HandHeart, HeartHandshake, KeyRound, Loader2, RefreshCw, Save, Users, GraduationCap, Building2 } from "lucide-react";
import { INDIAN_STATES } from "@/content/locations";
import { ROLE_FORM_LINKS } from "@/components/forms/RoleFormModal";
import { IssuedDocumentsNote, ProfilePhoto } from "./ProfilePhoto";
import { OtpVerifier, PhoneInput } from "@/components/forms/formFields";
import { EMAIL_RE, isValidPhone } from "@/components/forms/formRules";
import {
  confirmContactChange,
  getMemberAccount,
  sendContactChangeOtp,
  setMemberPassword,
  updateMyMemberDetails,
  type AccountRole,
  type MemberAccountInfo,
  type PersonAccount,
  type Visibility,
} from "@/services/memberService";

/**
 * Parts of the member portal beyond the card and receipts: quick ways to get involved, the member's
 * own details (editable), their password, and the history of their applications.
 */

const input =
  "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 outline-none focus:border-brand-orange disabled:bg-slate-50 disabled:text-slate-500";

export function MemberQuickActions({ onRenew, renewalOpen }: { onRenew: () => void; renewalOpen: boolean }) {
  const actions = [
    { to: "/donate", hash: "donation-form", label: "Donate", icon: HandHeart },
    { ...ROLE_FORM_LINKS.volunteer, label: "Volunteer", icon: Users },
    { ...ROLE_FORM_LINKS.mentor, label: "Become a mentor", icon: GraduationCap },
    { ...ROLE_FORM_LINKS.sponsor, label: "Sponsor a programme", icon: HeartHandshake },
    { ...ROLE_FORM_LINKS.partner, label: "Partner with us", icon: Building2 },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onRenew}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
          renewalOpen ? "bg-brand-orange text-white hover:bg-orange-600" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
        }`}
      >
        <RefreshCw className="w-3.5 h-3.5" /> Renew membership
      </button>
      {actions.map(({ to, hash, label, icon: Icon }) => (
        <Link
          key={to}
          to={to as any}
          hash={hash}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
        >
          <Icon className="w-3.5 h-3.5 text-brand-orange" /> {label}
        </Link>
      ))}
    </div>
  );
}

const VISIBILITY: { id: Visibility; title: string; desc: string }[] = [
  { id: "public", title: "Public", desc: "Your name is shown in the community lists." },
  { id: "anonymous", title: "Anonymous", desc: "You are counted and shown as “Anonymous Supporter”, without your name or place." },
  { id: "private", title: "Private", desc: "You are not shown or counted." },
];

const ROLE_LABEL: Record<AccountRole, string> = {
  member: "Member",
  donor: "Donor",
  volunteer: "Volunteer",
  mentor: "Mentor",
  partner: "Partner",
  sponsor: "Sponsor",
};
type RoleChoices = Partial<Record<AccountRole, Visibility | "">>;

/** One line of Public / Anonymous / Private buttons. */
function VisibilityRow({
  label,
  note,
  value,
  locked,
  onChange,
}: {
  label: string;
  note?: string;
  value: Visibility | "";
  locked?: boolean;
  onChange: (v: Visibility) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        {note && <p className="text-xs text-slate-500 leading-snug">{note}</p>}
      </div>
      <div role="radiogroup" aria-label={`${label}: visibility`} className="flex rounded-lg border border-slate-200 overflow-hidden shrink-0">
        {VISIBILITY.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={locked}
            onClick={() => onChange(o.id)}
            className={`px-2.5 py-1.5 text-xs font-semibold border-s first:border-s-0 border-slate-200 ${
              value === o.id ? "bg-[#071527] text-white" : "bg-white text-slate-600 enabled:hover:bg-slate-50"
            } ${locked ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
          >
            {o.title}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Photo and name, one for the person, and who sees them as a member, donor, volunteer and so on. */
export function AccountIdentityCard({ account, onUpdated }: { account: PersonAccount; onUpdated: () => void }) {
  const roles = account.roles || [];
  const saved = JSON.stringify(Object.fromEntries(roles.map((r) => [r.role, r.visibility === "mixed" ? "" : r.visibility])));
  const [name, setName] = useState(account.name);
  const [choices, setChoices] = useState<RoleChoices>(() => JSON.parse(saved));
  const [saving, setSaving] = useState(false);
  useEffect(() => setName(account.name), [account.name]);
  useEffect(() => setChoices(JSON.parse(saved)), [saved]);
  const open = roles.filter((r) => !r.locked);
  const everywhere = open.length && open.every((r) => choices[r.role] === choices[open[0].role]) ? choices[open[0].role] || "" : "";
  const savedChoices: RoleChoices = JSON.parse(saved);
  const roleVisibility = Object.fromEntries(
    Object.entries(choices).filter(([role, v]) => v && v !== savedChoices[role as AccountRole]),
  ) as Partial<Record<AccountRole, Visibility>>;

  const newName = name.replace(/\s+/g, " ").trim();
  const changes = {
    ...(account.canRename && newName !== account.name ? { name: newName } : {}),
    ...(Object.keys(roleVisibility).length ? { roleVisibility } : {}),
  };
  const changed = Object.keys(changes).length > 0;

  const save = async () => {
    if (changes.name !== undefined && changes.name.length < 3) {
      toast.error("Enter your full name (at least 3 letters).");
      return;
    }
    setSaving(true);
    try {
      const res = await updateMyMemberDetails(changes);
      if (!res.success) throw new Error(res.message);
      toast.success(res.message || "Your details are updated.");
      onUpdated();
    } catch (e: any) {
      toast.error(e?.message || "Could not update your details.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
      <h4 className="text-sm font-bold text-[#071527]">Photo, name and visibility</h4>
      <ProfilePhoto name={account.name} photoUrl={account.photoUrl} onUpdated={onUpdated} />
      <label className="block">
        <span className="text-xs font-semibold text-slate-600">Name</span>
        <input className={input} value={name} maxLength={60} disabled={!account.canRename} onChange={(e) => setName(e.target.value)} />
        <span className="block mt-1 text-xs text-slate-500">
          {account.canRename
            ? "Used for your account and for new receipts, cards and certificates. Tax receipts carry the name on your PAN."
            : "To change the organisation's name, please contact the office."}
        </span>
      </label>
      {roles.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-600">On the community pages</p>
          <ul className="mt-1.5 space-y-0.5 text-xs text-slate-500 leading-snug">
            {VISIBILITY.map((o) => (
              <li key={o.id}>
                <b className="font-semibold text-slate-700">{o.title}:</b> {o.desc}
              </li>
            ))}
          </ul>
          <div className="mt-2 divide-y divide-slate-100 border-y border-slate-100">
            {open.length > 1 && (
              <VisibilityRow
                label="All of these"
                note="Sets every line below at once."
                value={everywhere}
                onChange={(v) => setChoices((c) => ({ ...c, ...Object.fromEntries(open.map((r) => [r.role, v])) }))}
              />
            )}
            {roles.map((r) => (
              <VisibilityRow
                key={r.role}
                label={ROLE_LABEL[r.role]}
                note={
                  r.locked
                    ? "Applicants under 18 always stay private."
                    : !choices[r.role]
                      ? "You chose differently on different forms. Pick one for all of them."
                      : r.pending
                        ? "Used once your application is approved."
                        : r.role === "donor"
                          ? "For all your donations so far."
                          : undefined
                }
                value={choices[r.role] || ""}
                locked={r.locked}
                onChange={(v) => setChoices((c) => ({ ...c, [r.role]: v }))}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            A new form asks for your choice again. Changes can take a few minutes to show on the website.
          </p>
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={saving || !changed}
          className="px-4 py-2 rounded-xl bg-[#071527] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save
        </button>
      </div>
    </div>
  );
}

/** Mobile number and email with a "Change" button each. The new one is saved after an OTP sent to it. */
function ContactRows({ phone, email, onUpdated }: { phone?: string; email?: string; onUpdated: () => void }) {
  const [open, setOpen] = useState<"phone" | "email" | null>(null);
  const [code, setCode] = useState("+91");
  const [value, setValue] = useState("");
  const show = (kind: "phone" | "email" | null) => {
    setOpen(kind);
    setValue("");
  };
  const email_ = value.trim().toLowerCase();
  const ready = open === "phone" ? value.length === 10 && isValidPhone(code, value) : EMAIL_RE.test(email_);
  const change = open === "phone" ? { phone: value, countryCode: code } : { email: email_ };

  return (
    <>
      {(
        [
          ["phone", "Mobile", phone],
          ["email", "Email", email],
        ] as const
      ).map(([kind, label, current]) => (
        <div key={kind} className="py-2 border-b border-slate-100 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">{label}</span>
            <span className="flex flex-wrap justify-end gap-x-3 font-medium text-slate-800 text-end min-w-0">
              <span className="break-all">{current || "—"}</span>
              <button
                type="button"
                onClick={() => show(open === kind ? null : kind)}
                aria-label={open === kind ? `Cancel changing ${label.toLowerCase()}` : `Change ${label.toLowerCase()}`}
                className="text-xs font-bold text-brand-orange cursor-pointer"
              >
                {open === kind ? "Cancel" : current ? "Change" : "Add"}
              </button>
            </span>
          </div>
          {open === kind && (
            <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-1">
                  {kind === "phone" ? "New mobile number" : "New email"}
                </span>
                {kind === "phone" ? (
                  <PhoneInput countryCode={code} onCountryCodeChange={setCode} value={value} onChange={setValue} />
                ) : (
                  <input
                    type="email"
                    aria-label="New email"
                    className={`${input} bg-white`}
                    value={value}
                    placeholder="name@example.com"
                    onChange={(e) => setValue(e.target.value)}
                  />
                )}
              </div>
              {ready ? (
                <OtpVerifier
                  target={kind === "phone" ? `${code}${value}` : email_}
                  displayTarget={kind === "phone" ? `${code} ${value}` : email_}
                  verified={false}
                  onSend={(token) => sendContactChangeOtp(change, token)}
                  onVerify={(otp) => confirmContactChange(change, otp)}
                  onVerified={(res) => {
                    toast.success(res.message);
                    show(null);
                    onUpdated();
                  }}
                />
              ) : (
                <p className="text-xs text-slate-500">
                  We will send a code to the new {kind === "phone" ? "number" : "email"}. It is saved once you enter the code.
                </p>
              )}
            </div>
          )}
        </div>
      ))}
    </>
  );
}

/** The same for a donor or applicant without a membership. */
export function AccountContactCard({ account, onUpdated }: { account: PersonAccount; onUpdated: () => void }) {
  return (
    <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-2">
      <h4 className="text-sm font-bold text-[#071527]">Mobile and email</h4>
      <ContactRows phone={account.phone} email={account.email} onUpdated={onUpdated} />
    </div>
  );
}

interface RawMember {
  name?: string;
  memberNo?: string;
  fatherName?: string;
  phone?: string;
  email?: string;
  address?: string;
  district?: string;
  state?: string;
  pincode?: string;
  category?: string;
}

export function MemberAccountTab({
  member,
  identity,
  onUpdated,
}: {
  member: RawMember;
  identity?: PersonAccount | null;
  onUpdated: () => void;
}) {
  const initial = {
    fatherName: member.fatherName || "",
    address: member.address || "",
    district: member.district || "",
    state: member.state || "",
    pincode: member.pincode || "",
  };
  const [details, setDetails] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [account, setAccount] = useState<MemberAccountInfo | null>(null);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    getMemberAccount()
      .then((r) => r.success && r.data && setAccount(r.data))
      .catch(() => undefined);
  }, []);

  const saveDetails = async () => {
    if (details.pincode && !/^\d{6}$/.test(details.pincode)) {
      toast.error("PIN code must be 6 digits.");
      return;
    }
    setSaving(true);
    try {
      const res = await updateMyMemberDetails(details);
      if (!res.success) throw new Error(res.message);
      toast.success(res.message || "Your details are updated.");
      setEditing(false);
      onUpdated();
    } catch (e: any) {
      toast.error(e?.message || "Could not update your details.");
    } finally {
      setSaving(false);
    }
  };

  const needsCurrent = account?.hasPassword && account.signedInWith === "password";
  const savePassword = async () => {
    if (pw.next.length < 8 || !/[A-Za-z]/.test(pw.next) || !/\d/.test(pw.next)) {
      toast.error("Use at least 8 characters with letters and a number.");
      return;
    }
    if (pw.next !== pw.confirm) {
      toast.error("The two passwords do not match.");
      return;
    }
    setPwSaving(true);
    try {
      const res = await setMemberPassword(pw.next, needsCurrent ? pw.current : undefined);
      if (!res.success) throw new Error(res.message);
      toast.success(res.message);
      setPw({ current: "", next: "", confirm: "" });
      setAccount((a) => (a ? { ...a, hasPassword: true, passwordSetAt: new Date().toISOString() } : a));
    } catch (e: any) {
      toast.error(e?.message || "Could not save the password.");
    } finally {
      setPwSaving(false);
    }
  };

  const row = (label: string, value?: string) => (
    <div className="flex justify-between gap-4 py-2 border-b border-slate-100 last:border-0 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd data-personal className="font-medium text-slate-800 text-end">{value || "—"}</dd>
    </div>
  );

  return (
    <div className="space-y-5">
    <IssuedDocumentsNote />
    <div className="grid lg:grid-cols-2 gap-5 items-start">
      {identity && <AccountIdentityCard account={identity} onUpdated={onUpdated} />}
      <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-[#071527]">My details</h4>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-brand-orange cursor-pointer">
              Edit
            </button>
          )}
        </div>
        <ContactRows phone={member.phone} email={member.email} onUpdated={onUpdated} />
        {!editing ? (
          <dl className="!mt-0">
            {row("Membership ID", member.memberNo)}
            {row("Father's / husband's name", member.fatherName)}
            {row("Address", member.address)}
            {row("District", member.district)}
            {row("State", member.state)}
            {row("PIN code", member.pincode)}
          </dl>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Father's / husband's name</span>
              <input className={input} value={details.fatherName} onChange={(e) => setDetails({ ...details, fatherName: e.target.value })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Address</span>
              <textarea rows={2} className={input} value={details.address} onChange={(e) => setDetails({ ...details, address: e.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">District</span>
                <input className={input} value={details.district} onChange={(e) => setDetails({ ...details, district: e.target.value })} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">PIN code</span>
                <input
                  className={input}
                  inputMode="numeric"
                  maxLength={6}
                  value={details.pincode}
                  onChange={(e) => setDetails({ ...details, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">State</span>
              <select className={input} value={details.state} onChange={(e) => setDetails({ ...details, state: e.target.value })}>
                {!INDIAN_STATES.includes(details.state as any) && details.state && <option value={details.state}>{details.state}</option>}
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDetails(initial);
                  setEditing(false);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveDetails}
                disabled={saving || !details.state.trim() || !details.district.trim()}
                className="px-4 py-2 rounded-xl bg-[#071527] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save details
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3">
        <h4 className="text-sm font-bold text-[#071527] flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-brand-orange" /> {account?.hasPassword ? "Change password" : "Set a password"}
        </h4>
        <p className="text-xs text-slate-500">
          {account?.hasPassword
            ? "You can sign in with your membership ID and password, or with an OTP."
            : "Set a password to sign in next time with your membership ID and password, without waiting for an OTP."}
        </p>
        {needsCurrent && (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Current password</span>
            <PasswordInput autoComplete="current-password" className={input} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </label>
        )}
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">New Password</span>
          <PasswordInput autoComplete="new-password" className={input} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Confirm Password</span>
          <PasswordInput autoComplete="new-password" className={input} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
        </label>
        <p className="text-[13px] text-slate-500">At least 8 characters, with letters and a number.</p>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={savePassword}
            disabled={pwSaving || !pw.next || (needsCurrent && !pw.current)}
            className="px-4 py-2 rounded-xl bg-brand-orange hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {pwSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />} Save password
          </button>
        </div>
      </div>
    </div>
    </div>
  );
}

const APP_TYPE_LABEL: Record<string, string> = {
  volunteer: "Volunteer",
  mentor: "Mentor",
  partner: "Partnership",
  sponsor: "Sponsorship",
  career: "Job application",
  internship: "Internship",
  membership: "Membership",
};

/** Roles the person now holds, from their approved applications. */
export function approvedRoles(applications: { type: string; status: string }[] = []) {
  return ["volunteer", "mentor"]
    .filter((type) => applications.some((a) => a.type === type && a.status === "Approved"))
    .map((type) => APP_TYPE_LABEL[type]);
}

const APP_STATUS_STYLE: Record<string, string> = {
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Rejected: "bg-red-50 text-red-700 border-red-200",
};

export function MemberInvolvementTab({
  applications,
}: {
  applications: { applicationId: string; type: string; status: string; createdAt: string }[];
}) {
  if (!applications.length) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
        <p className="text-sm text-slate-600">You have not applied to volunteer, mentor, sponsor or partner yet.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/volunteer" hash="volunteer-form" className="px-3.5 py-2 rounded-xl bg-[#071527] text-white text-xs font-bold">
            Volunteer
          </Link>
          <Link to="/get-involved" className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
            All ways to get involved
          </Link>
        </div>
      </div>
    );
  }
  const roles = approvedRoles(applications);
  return (
    <div className="space-y-4">
    {roles.length > 0 && (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <p className="text-sm font-semibold text-emerald-800">You are an approved ISLAH {roles.join(" and ")}.</p>
        <Link to="/about/community" search={{ tab: "volunteers" } as any} className="text-sm font-bold text-emerald-800 hover:underline">
          View volunteer list
        </Link>
      </div>
    )}
    <div className="overflow-x-auto rounded-2xl border border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-[13px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="text-start px-4 py-2.5">Applied for</th>
            <th className="hidden sm:table-cell text-start px-4 py-2.5">Reference</th>
            <th className="hidden sm:table-cell text-start px-4 py-2.5">Date</th>
            <th className="text-start px-4 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((a) => (
            <tr key={a.applicationId} className="border-t border-slate-100">
              <td className="px-4 py-2.5 font-medium text-slate-800">
                {APP_TYPE_LABEL[a.type] || a.type}
                <span className="block sm:hidden font-mono font-normal text-[13px] text-slate-500 whitespace-nowrap">{a.applicationId}</span>
              </td>
              <td className="hidden sm:table-cell px-4 py-2.5 font-mono text-xs text-slate-600">{a.applicationId}</td>
              <td className="hidden sm:table-cell px-4 py-2.5 text-slate-600">
                {a.createdAt ? new Date(a.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
              </td>
              <td className="px-4 py-2.5">
                <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${APP_STATUS_STYLE[a.status] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
                  {a.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}
