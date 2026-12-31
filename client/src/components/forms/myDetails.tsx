import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Link } from "@tanstack/react-router";
import { Lock, UserRound } from "lucide-react";
import { getMyDetails, useMemberSignedIn, type MyDetails } from "@/services/memberService";
import { INDIAN_STATES } from "@/content/locations";
import { inputClass } from "./inputClass";
import { EMAIL_RE, isValidPhone } from "./formRules";

/**
 * Forms filled from My Account. For a signed-in person the name, mobile number and email come from the
 * account and are not changed in a form; the address, age group and gender are filled in and stay open.
 */
export function useMyDetails(enabled = true): { signedIn: boolean; details: MyDetails | null } {
  const signedIn = useMemberSignedIn();
  const [details, setDetails] = useState<MyDetails | null>(null);
  useEffect(() => {
    if (!signedIn) return setDetails(null);
    if (!enabled) return;
    let alive = true;
    // Without an answer the form simply stays empty, as for a visitor.
    getMyDetails()
      .then((d) => alive && setDetails(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [signedIn, enabled]);
  return { signedIn, details };
}

export interface FixedContact {
  name?: string;
  phone?: string;
  countryCode?: string;
  email?: string;
}

const NOTHING_FIXED: FixedContact = {};

/** The name, mobile number and email that a personal form takes from the account. A missing or wrong one stays open. */
export function useFixedContact(details: MyDetails | null, personal = true): FixedContact {
  return useMemo(() => {
    if (!details || details.organisation || !personal) return NOTHING_FIXED;
    return {
      name: details.name,
      ...(isValidPhone(details.countryCode, details.phone)
        ? { phone: details.phone, countryCode: details.countryCode }
        : {}),
      ...(EMAIL_RE.test(details.email) ? { email: details.email } : {}),
    };
  }, [details, personal]);
}

/** The place, only when the form can show it: a state it does not list is left out. */
export function knownPlace(d: MyDetails) {
  const { country, state, city } = d;
  return state && city && (country !== "India" || INDIAN_STATES.includes(state))
    ? { country, state, city }
    : null;
}

type Group<T> = Partial<T>;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : v ? "x" : "");

function fillGroups<T extends object>(
  values: T,
  groups: Group<T>[],
  before: Group<T>[],
  empty: T,
): T {
  const out = { ...values };
  const untouched = (g: Group<T>) => (Object.keys(g) as (keyof T)[]).every((k) => out[k] === g[k]);
  // What an earlier sign-in filled in goes when that person signs out.
  for (const g of before)
    if (untouched(g)) for (const k of Object.keys(g) as (keyof T)[]) out[k] = empty[k];
  for (const g of groups) {
    const keys = Object.keys(g) as (keyof T)[];
    // A group is one answer (state and city, say): it is filled in whole, and never over something typed.
    if (keys.every((k) => !text(out[k]) || out[k] === empty[k])) Object.assign(out, g);
  }
  return out;
}

/**
 * Fills in `groups` of a form's values. Returns the values of an untouched form, so a form that was only filled
 * in by us does not count as changed.
 */
export function useAccountFill<T extends object>(
  empty: T,
  groups: (Group<T> | null | false | undefined)[],
  setValues: Dispatch<SetStateAction<T>>,
  ready = true,
): T {
  const key = JSON.stringify(groups.filter(Boolean));
  const last = useRef<Group<T>[]>([]);
  useEffect(() => {
    if (!ready) return;
    const next: Group<T>[] = JSON.parse(key);
    const before = last.current;
    last.current = next;
    if (next.length || before.length) setValues((prev) => fillGroups(prev, next, before, empty));
  }, [key, ready, empty, setValues]);
  return useMemo(() => fillGroups(empty, JSON.parse(key), [], empty), [empty, key]);
}

/** Answers that only make sense together. */
const TOGETHER = [
  ["country", "state", "city", "district"],
  ["orgCountry", "orgState", "orgCity"],
  ["countryCode", "phone"],
  ["orgCountryCode", "orgPhone"],
  ["repCountryCode", "repPhone"],
];

/** Only what the person changed: details from the account are not copied into the browser's draft. */
export function changedValues<T extends object>(values: T, base: T): Partial<T> {
  const differs = (k: string) =>
    JSON.stringify(values[k as keyof T]) !== JSON.stringify(base[k as keyof T]);
  return Object.fromEntries(
    Object.entries(values).filter(
      ([k]) => differs(k) || TOGETHER.some((set) => set.includes(k) && set.some(differs)),
    ),
  ) as Partial<T>;
}

/** A detail from the account, shown in place of its box. */
export function LockedValue({
  value,
  label,
  className = "",
}: {
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        readOnly
        aria-label={label}
        dir="auto"
        className={`${className || inputClass(false)} !pe-10 rtl:!pl-10 !bg-slate-50 cursor-not-allowed`}
      />
      <Lock
        aria-hidden
        className="w-4 h-4 text-slate-400 absolute end-3 top-1/2 -translate-y-1/2"
      />
    </div>
  );
}

/** At the top of a form: where the details come from, or a way to have them filled in. */
export function AccountNote({
  signedIn,
  filled,
  className = "",
}: {
  signedIn: boolean;
  filled: boolean;
  className?: string;
}) {
  if (signedIn && !filled) return null;
  return (
    <p
      className={`flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] leading-snug text-slate-700 ${className}`}
    >
      <UserRound aria-hidden className="w-4 h-4 mt-px shrink-0 text-brand-orange" />
      <span>
        {signedIn
          ? "Your details are filled in from your account."
          : "Already with ISLAH? Sign in and we will fill in your details."}{" "}
        <Link
          to="/my-account"
          target="_blank"
          className="font-semibold text-brand-orange hover:underline"
        >
          {signedIn ? "Change them in My Account" : "Sign in"}
        </Link>
      </span>
    </p>
  );
}
