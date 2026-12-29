import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { lookupAccount, type AccountLookup } from "@/services/memberService";
import { inputClass } from "./formFields";

/**
 * One name per person. When the mobile number or email already belongs to someone, the forms use that
 * account's name and do not let it be typed over; it changes only in My Account. The server applies the
 * same rule when it saves the payment, so a failed lookup here never creates a second name.
 */
export function useAccountName(
  contact: { phone: string; email: string },
  enabled: boolean,
  form?: "application",
): AccountLookup | null {
  const { phone, email } = contact;
  const [found, setFound] = useState<{ key: string; account: AccountLookup | null } | null>(null);
  const cache = useRef(new Map<string, AccountLookup | null>());
  const key = enabled && (phone || email) ? `${phone}|${email.toLowerCase()}` : "";

  useEffect(() => {
    if (!key) return;
    const known = cache.current.get(key);
    if (known !== undefined) {
      setFound({ key, account: known });
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      lookupAccount(phone, email, form)
        .then((res) => {
          const account = res.known && res.name ? { name: res.name, owner: Boolean(res.owner), matchedBy: res.matchedBy, conflict: res.conflict } : null;
          cache.current.set(key, account);
          if (alive) setFound({ key, account });
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // phone and email are both part of the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return key && found?.key === key ? found.account : null;
}

/**
 * Under the mobile number or email that is already someone's: the applicant confirms that they are that
 * person, or corrects the contact. The name is masked, so a stranger's number does not reveal who has it.
 */
export function ContactInUse({
  account,
  confirmed,
  onConfirm,
}: {
  account: AccountLookup;
  confirmed: boolean;
  onConfirm: (yes: boolean) => void;
}) {
  const what = account.matchedBy === "email" ? "email" : "mobile number";
  return (
    <div role="status" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-slate-800 leading-relaxed">
      {account.conflict ? (
        <p>
          This mobile number and this email belong to two different people in our records. Please enter your own mobile
          number and your own email.
        </p>
      ) : (
        <>
          <p>
            This {what} is already registered with us under the name <strong>{account.name}</strong>.
          </p>
          <label className="mt-2 flex items-start gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => onConfirm(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#f97316]"
            />
            <span>Yes, this is my name. Use it for this application.</span>
          </label>
          <p className="mt-1.5 text-slate-600">Not you? Please enter your own {what}.</p>
        </>
      )}
    </div>
  );
}

/** The account's name in place of the name box. */
export function LockedName({ account }: { account: AccountLookup }) {
  return (
    <>
      <div className="relative">
        <input
          type="text"
          value={account.name}
          readOnly
          aria-label="Full name"
          className={`${inputClass(false)} pr-10 !bg-slate-50 cursor-not-allowed`}
        />
        <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
      </div>
      <p className="mt-1 text-xs text-slate-600 leading-snug">
        {account.owner ? "This is the name on your account. " : "This mobile number or email already has an account. "}
        To change the name,{" "}
        <Link to="/my-account" className="font-semibold text-brand-orange hover:underline">
          {account.owner ? "open My Account" : "sign in to My Account"}
        </Link>
        .
      </p>
    </>
  );
}
