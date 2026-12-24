import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { HandHeart, HeartHandshake, KeyRound, Loader2, RefreshCw, Save, Users, GraduationCap, Building2 } from "lucide-react";
import { INDIAN_STATES } from "@/content/locations";
import {
  getMemberAccount,
  setMemberPassword,
  updateMyMemberDetails,
  type MemberAccountInfo,
} from "@/services/memberService";

/**
 * Parts of the member portal beyond the card and receipts: quick ways to get involved, the member's
 * own details (editable), their password, and the history of their applications.
 */

const input =
  "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 outline-none focus:border-brand-orange disabled:bg-slate-50 disabled:text-slate-500";

export function MemberQuickActions({ onRenew, renewalOpen }: { onRenew: () => void; renewalOpen: boolean }) {
  const actions = [
    { to: "/donate", label: "Donate", icon: HandHeart },
    { to: "/volunteer", label: "Volunteer", icon: Users },
    { to: "/mentor", label: "Become a mentor", icon: GraduationCap },
    { to: "/sponsor", label: "Sponsor a programme", icon: HeartHandshake },
    { to: "/partner", label: "Partner with us", icon: Building2 },
  ] as const;
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onRenew}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
          renewalOpen ? "bg-brand-orange text-white hover:bg-orange-600" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
        }`}
      >
        <RefreshCw className="w-3.5 h-3.5" /> {renewalOpen ? "Renew membership" : "Membership & renewal"}
      </button>
      {actions.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to as any}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
        >
          <Icon className="w-3.5 h-3.5 text-brand-orange" /> {label}
        </Link>
      ))}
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
  isPublicConsent?: boolean;
}

export function MemberAccountTab({ member, onUpdated }: { member: RawMember; onUpdated: () => void }) {
  const initial = {
    fatherName: member.fatherName || "",
    address: member.address || "",
    district: member.district || "",
    state: member.state || "",
    pincode: member.pincode || "",
    isPublicConsent: member.isPublicConsent !== false,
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
      <dd className="font-medium text-slate-800 text-right">{value || "—"}</dd>
    </div>
  );

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-[#071527]">My details</h4>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-brand-orange cursor-pointer">
              Edit
            </button>
          )}
        </div>
        {!editing ? (
          <dl>
            {row("Name", member.name)}
            {row("Membership ID", member.memberNo)}
            {row("Father's / husband's name", member.fatherName)}
            {row("Mobile", member.phone)}
            {row("Email", member.email)}
            {row("Address", member.address)}
            {row("District", member.district)}
            {row("State", member.state)}
            {row("PIN code", member.pincode)}
            {row("Shown in members directory", member.isPublicConsent !== false ? "Yes" : "No")}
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
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={details.isPublicConsent}
                onChange={(e) => setDetails({ ...details, isPublicConsent: e.target.checked })}
              />
              Show my name in the public members directory
            </label>
            <p className="text-[11px] text-slate-500">
              To change your name, mobile number or email, please contact the office (mobile can also be changed at renewal).
            </p>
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
            <input type="password" autoComplete="current-password" className={input} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </label>
        )}
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">New Password</span>
          <input type="password" autoComplete="new-password" className={input} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Confirm Password</span>
          <input type="password" autoComplete="new-password" className={input} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
        </label>
        <p className="text-[11px] text-slate-500">At least 8 characters, with letters and a number.</p>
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
          <Link to="/volunteer" className="px-3.5 py-2 rounded-xl bg-[#071527] text-white text-xs font-bold">
            Volunteer
          </Link>
          <Link to="/get-involved" className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
            All ways to get involved
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="text-left px-4 py-2.5">Applied for</th>
            <th className="text-left px-4 py-2.5">Reference</th>
            <th className="text-left px-4 py-2.5">Date</th>
            <th className="text-left px-4 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((a) => (
            <tr key={a.applicationId} className="border-t border-slate-100">
              <td className="px-4 py-2.5 font-medium text-slate-800">{APP_TYPE_LABEL[a.type] || a.type}</td>
              <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{a.applicationId}</td>
              <td className="px-4 py-2.5 text-slate-600">
                {a.createdAt ? new Date(a.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
              </td>
              <td className="px-4 py-2.5">
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold capitalize">{a.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
