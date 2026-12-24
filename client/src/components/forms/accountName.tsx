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
export function useAccountName(contact: { phone: string; email: string }, enabled: boolean): AccountLookup | null {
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
      lookupAccount(phone, email)
        .then((res) => {
          const account = res.known && res.name ? { name: res.name, owner: Boolean(res.owner) } : null;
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
