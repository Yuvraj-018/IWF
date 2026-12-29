import { SiteSetting } from "../models/SiteSetting.js";

/**
 * The same detail (the main phone, an office address, a trustee's name) is kept in several website settings.
 * When it changes in one of them, every other place that held the same old value follows. A place with a
 * different value was given its own on purpose and stays as it is.
 */
interface TextChange {
  kind: "phone" | "email" | "address" | "text";
  from: string;
  to: string;
}
interface PersonChange {
  name: string;
  /** Field → [old, new]. */
  fields: Partial<Record<"name" | "title" | "email" | "photo", [string, string]>>;
}
export interface Changes {
  texts: TextChange[];
  people: PersonChange[];
  registeredAddress?: string;
}

/** Where the details show up, in the words of the CMS. */
const LABEL: Record<string, string> = {
  contact_info: "main phone and email",
  contact_offices: "Contact page",
  social_links: "WhatsApp link",
  announcements: "announcement bar",
  org_profile: "organisation details and receipts",
  leadership_data: "Leadership",
  legal_page: "Legal Status page",
};
const labelOf = (key: string) => LABEL[key] || (key.startsWith("policy") ? "policies" : key.replace(/_/g, " "));

/** Files each page keeps for itself, and the community list, are not details to keep in step. */
const NOT_LINKED = ["community_directory", "site_documents", "statutory_reports", "annual_reports_data"];

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const digits = (v: string) => v.replace(/\D/g, "");
const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (v: string) => v.match(/[\p{L}\p{N}]+/gu) || [];
const isRegistered = (office: any) => /registered/i.test(office?.badge || "");

const LEADER_LISTS = ["trustees", "executive", "advisory", "field"];
const leaders = (data: any): any[] => LEADER_LISTS.flatMap((l) => (Array.isArray(data?.[l]) ? data[l] : []));
const personFields = (p: any, leader: boolean) => ({
  name: clean(p?.name),
  title: clean(leader ? p?.designation : p?.title),
  email: clean(p?.email),
  photo: clean(leader ? p?.image : p?.photoUrl),
});

function peopleChanges(before: any[], after: any[], leader: boolean): PersonChange[] {
  return after.flatMap((p) => {
    const old = before.find((b) => b?.id && b.id === p?.id);
    if (!old) return [];
    const [was, now] = [personFields(old, leader), personFields(p, leader)];
    if (!was.name || !now.name) return [];
    const fields: PersonChange["fields"] = {};
    for (const f of ["name", "title", "email", "photo"] as const) if (was[f] && now[f] && was[f] !== now[f]) fields[f] = [was[f], now[f]];
    return Object.keys(fields).length ? [{ name: was.name, fields }] : [];
  });
}

/** What changed in a setting that other settings may repeat. */
export function changesIn(key: string, before: any, after: any): Changes {
  const changes: Changes = { texts: [], people: [] };
  const text = (kind: TextChange["kind"], from: unknown, to: unknown) => {
    const [a, b] = [clean(from), clean(to)];
    if (a && b && a !== b) changes.texts.push({ kind, from: a, to: b });
  };
  if (!before || !after) return changes;
  if (key === "contact_info") {
    text("phone", before.primaryPhone, after.primaryPhone);
    text("email", before.primaryEmail, after.primaryEmail);
  }
  if (key === "org_profile") {
    text("address", before.registeredAddress, after.registeredAddress);
    if (clean(after.registeredAddress) && clean(before.registeredAddress) !== clean(after.registeredAddress)) {
      changes.registeredAddress = clean(after.registeredAddress);
    }
    text("email", before.receiptEmail, after.receiptEmail);
    for (const f of ["website", "pan", "reg12AB", "approval80G", "darpan", "csr1", "tan", "bankAccountNo", "bankIfsc"]) {
      text("text", before[f], after[f]);
    }
  }
  if (key === "contact_offices") {
    for (const office of after.offices || []) {
      const old = (before.offices || []).find((o: any) => o?.id && o.id === office?.id);
      if (!old) continue;
      text("address", old.address, office.address);
      if (isRegistered(office) && clean(office.address) && clean(old.address) !== clean(office.address)) {
        changes.registeredAddress = clean(office.address);
      }
    }
    changes.people = peopleChanges(before.persons || [], after.persons || [], false);
  }
  if (key === "leadership_data") changes.people = peopleChanges(leaders(before), leaders(after), true);
  return changes;
}

export const hasChanges = (c: Changes) => c.texts.length > 0 || c.people.length > 0 || Boolean(c.registeredAddress);

function replaceIn(value: string, { kind, from, to }: TextChange): string {
  const link = /^https?:\/\//i.test(value);
  if (kind === "phone") {
    const [old, next] = [digits(from), digits(to)];
    if (old.length < 10 || old.length > 13 || next.length < 10 || next.length > 13) return value === from ? to : value;
    if (link) {
      if (!/wa\.me|whatsapp/i.test(value)) return value;
      return value.replace(new RegExp(`(?<!\\d)(?:91)?${old.slice(-10)}(?!\\d)`, "g"), next.length === 10 ? `91${next}` : next);
    }
    const spaced = old.slice(-10).split("").join("[\\s-]?");
    return value.replace(new RegExp(`(?<![\\d+])(?:\\+?91[\\s-]?)?${spaced}(?!\\d)`, "g"), () => to);
  }
  if (link) return value === from ? to : value;
  if (kind === "address") {
    const parts = words(from);
    if (parts.length < 4) return value;
    const country = /^india$/i.test(parts[parts.length - 1]) ? parts.pop() : undefined;
    // "New Delhi, Delhi" is also written "New Delhi": a word that repeats the one before it may be missing.
    const gap = "[^\\p{L}\\p{N}]+";
    const body = parts
      .map((w, i) => (i === 0 ? escape(w) : w.toLowerCase() === parts[i - 1].toLowerCase() ? `(?:${gap}${escape(w)})?` : gap + escape(w)))
      .join("");
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])${country ? "([^\\p{L}\\p{N}]+India(?![\\p{L}\\p{N}]))?" : ""}`, "giu");
    // An address written without the country keeps it that way.
    return value.replace(pattern, (_m, withCountry) =>
      country && typeof withCountry !== "string" ? to.replace(/[\s,]+India\s*$/i, "") : to
    );
  }
  return value.replace(new RegExp(`(?<![\\p{L}\\p{N}._%+-])${escape(from)}(?![\\p{L}\\p{N}])`, "giu"), () => to);
}

function walk(value: any, texts: TextChange[]): any {
  if (typeof value === "string") {
    // Marked first and filled in at the end, so that one new value is never taken for another old one.
    const marked = texts.reduce((v, change, i) => {
      const mark = `\u0001${String.fromCharCode(0xe000 + i)}\u0001`;
      if (change.kind === "phone" || change.kind === "address" || /^https?:/i.test(v)) return replaceIn(v, change);
      return replaceIn(v, { ...change, to: mark });
    }, value);
    return marked.replace(/\u0001(.)\u0001/g, (_m, c) => texts[c.charCodeAt(0) - 0xe000].to);
  }
  if (Array.isArray(value)) return value.map((v) => walk(v, texts));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, texts)]));
  }
  return value;
}

/**
 * Page edits are [original wording, new wording]. The website finds the text by its original wording, which
 * stays when it is written in the code and changes when it comes from a setting, so both are kept.
 */
function followPageText(data: any, texts: TextChange[]): any {
  const pairs: [string, string][] = Array.isArray(data.text) ? data.text : Object.entries(data.text || {});
  const next = new Map<string, string>();
  for (const [original, wording] of pairs) next.set(original, walk(wording, texts));
  for (const [original] of pairs) {
    const now = walk(original, texts);
    if (!next.has(now)) next.set(now, next.get(original)!);
  }
  const same = pairs.length === next.size && pairs.every(([o, w]) => next.get(o) === w);
  return same ? data : { ...data, text: [...next] };
}

/** The setting with the changes applied; the same content when it repeats none of them. */
export function followChanges(key: string, data: any, changes: Changes): any {
  if (!data || NOT_LINKED.includes(key)) return data;
  if (key.startsWith("page_text_")) return followPageText(data, changes.texts);
  const next = walk(data, changes.texts);
  if (changes.registeredAddress) {
    if (key === "org_profile") next.registeredAddress = changes.registeredAddress;
    if (key === "contact_offices") {
      for (const office of next.offices || []) if (isRegistered(office)) office.address = changes.registeredAddress;
    }
  }
  const person = (p: any, names: Record<"name" | "title" | "email" | "photo", string>) => {
    const change = changes.people.find((c) => c.name === clean(p?.name));
    if (!change) return;
    for (const [field, [from, to]] of Object.entries(change.fields) as [keyof typeof names, [string, string]][]) {
      if (clean(p[names[field]]) === from) p[names[field]] = to;
    }
  };
  if (key === "leadership_data") leaders(next).forEach((p) => person(p, { name: "name", title: "designation", email: "email", photo: "image" }));
  if (key === "contact_offices") {
    (next.persons || []).forEach((p: any) => person(p, { name: "name", title: "title", email: "email", photo: "photoUrl" }));
    for (const office of next.offices || []) {
      const renamed = changes.people.find((c) => c.fields.name && c.name === clean(office.inCharge));
      if (renamed) office.inCharge = renamed.fields.name![1];
    }
  }
  return next;
}

/** Carries a saved change to the other settings. Returns the places that changed, for the CMS to name. */
export async function updateLinkedSettings(savedKey: string, before: any, after: any): Promise<{ key: string; label: string }[]> {
  const changes = changesIn(savedKey, before, after);
  if (!hasChanges(changes)) return [];
  const others = await SiteSetting.find({ key: { $nin: [savedKey, ...NOT_LINKED] } }).select("key data").lean();
  const updated: { key: string; label: string }[] = [];
  for (const { key, data } of others as any[]) {
    const next = followChanges(key, data, changes);
    if (JSON.stringify(next) === JSON.stringify(data)) continue;
    await SiteSetting.updateOne({ key }, { $set: { data: next } });
    updated.push({ key, label: labelOf(key) });
  }
  return updated;
}
