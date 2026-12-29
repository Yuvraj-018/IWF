/**
 * One name per person, community lists and certificates, tested through the real routes.
 * Uses an in-memory stand-in for MongoDB: nothing is read from or written to a real database, no email
 * is sent and Razorpay is not called.
 *
 *   npx tsx src/scripts/testCommunityAccounts.ts
 *   npx tsx src/scripts/testCommunityAccounts.ts --serve=4599   # then keeps serving the test data, to try the pages by hand
 */
for (const k of ["SMTP_USER", "SMTP_PASS", "GMAIL_USER", "GMAIL_APP_PASSWORD", "MONGODB_URI"]) process.env[k] = "";
process.env.JWT_SECRET = "local-test-secret-not-used-anywhere-else";
process.env.RAZORPAY_KEY_ID = "rzp_test_local";
process.env.RAZORPAY_KEY_SECRET = "local_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "local_hook";
process.env.OTP_TEST_MODE = "true"; // codes are printed, never sent
process.env.APITXT_AUTH_KEY = "";
process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA"; // Cloudflare's test key

import crypto from "crypto";
import type { AddressInfo } from "net";

// ── In-memory collections ────────────────────────────────────────────────────
type Doc = Record<string, any>;
const db: Record<string, Doc[]> = {};
const at = (d: any, path: string) => path.split(".").reduce((v, k) => (v == null ? undefined : v[k]), d);
const put = (d: any, path: string, value: any) => {
  const keys = path.split(".");
  const last = keys.pop()!;
  const target = keys.reduce((v, k) => (v[k] ??= {}), d);
  if (value === undefined) delete target[last];
  else target[last] = value;
};
const plain = (v: any) => (v instanceof Date ? v.getTime() : v && v._bsontype ? String(v) : v);
const same = (a: any, b: any) => (a ?? null) === null || (b ?? null) === null ? (a ?? null) === (b ?? null) : plain(a) === plain(b);
function test(value: any, cond: any): boolean {
  if (cond instanceof RegExp) return cond.test(String(value ?? ""));
  const ops = cond && typeof cond === "object" && !cond._bsontype && !(cond instanceof Date) && Object.keys(cond).some((k) => k[0] === "$");
  if (!ops) return same(value, cond);
  return Object.entries(cond).every(([op, x]: [string, any]) => {
    if (op === "$in") return x.some((y: any) => test(value, y));
    if (op === "$nin") return !x.some((y: any) => test(value, y));
    if (op === "$ne") return !same(value, x);
    if (op === "$gte") return value != null && plain(value) >= plain(x);
    if (op === "$gt") return value != null && plain(value) > plain(x);
    if (op === "$lt") return value != null && plain(value) < plain(x);
    if (op === "$exists") return (value !== undefined) === x;
    if (op === "$type") return x === "array" ? Array.isArray(value) : typeof value === x;
    if (op === "$regex") return new RegExp(x.source ?? x, cond.$options ?? x.flags).test(String(value ?? ""));
    if (op === "$options") return true;
    throw new Error(`operator ${op} is not covered by the test database`);
  });
}
const matches = (d: Doc, q: Doc = {}): boolean =>
  Object.entries(q).every(([k, c]) =>
    k === "$or" ? c.some((x: Doc) => matches(d, x)) : k === "$and" ? c.every((x: Doc) => matches(d, x)) : test(at(d, k), c)
  );
function change(d: Doc, u: Doc, inserting: boolean, arrayFilters: Doc[] = []) {
  for (const [op, fields] of Object.entries(u)) {
    for (const [k, v] of Object.entries(fields as Doc)) {
      if (op === "$set" || (op === "$setOnInsert" && inserting)) {
        const m = /^(.*)\.\$\[card\]\.(.*)$/.exec(k);
        if (m) at(d, m[1]).filter((card: Doc) => matches({ card }, arrayFilters[0])).forEach((card: Doc) => put(card, m[2], v));
        else put(d, k, v);
      } else if (op === "$unset") put(d, k, undefined);
      else if (op === "$inc") put(d, k, (at(d, k) || 0) + (v as number));
      else if (op === "$addToSet") put(d, k, [...new Set([...(at(d, k) || []), v])]);
      else if (op === "$pull") put(d, k, (at(d, k) || []).filter((x: any) => !test(x, v)));
      else if (op !== "$setOnInsert") throw new Error(`update ${op} is not covered by the test database`);
    }
  }
}
const clone = (v: any): any =>
  Array.isArray(v) ? v.map(clone) : v && typeof v === "object" && !v._bsontype && !(v instanceof Date) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
function pick(d: Doc, projection?: Doc) {
  const wanted = Object.entries(projection || {}).filter(([, v]) => v === 1 || v === true).map(([k]) => k);
  if (!wanted.length) return clone(d);
  const out: Doc = { _id: d._id };
  for (const k of wanted) if (at(d, k) !== undefined) put(out, k, clone(at(d, k)));
  return out;
}

async function main() {
  const { default: mongoose } = await import("mongoose");
  const { default: express } = await import("express");
  const { Donation } = await import("../models/Donation.js");
  const { Member } = await import("../models/Member.js");
  const { Application } = await import("../models/Application.js");
  const { SiteSetting } = await import("../models/SiteSetting.js");
  const { apiRouter } = await import("../routes/index.js");
  const { razorpayInstance, RAZORPAY_CONFIG } = await import("../config/razorpay.js");
  const { signDonorSession, signMemberSession } = await import("../utils/memberSession.js");
  const { formatValidTill } = await import("../services/membershipRules.js");
  const { invalidateCache } = await import("../middlewares/cache.js");

  if (RAZORPAY_CONFIG.key_secret !== "local_secret") throw new Error("Refusing to run with real keys");
  const rows = (c: any) => (db[c.name] ??= []);
  const upsert = (c: any, q: Doc, u: Doc, o: Doc = {}) => {
    let d = rows(c).find((x) => matches(x, q));
    const inserted = !d && o.upsert;
    if (inserted) {
      d = { _id: new mongoose.Types.ObjectId() };
      for (const [k, v] of Object.entries(q)) if (k[0] !== "$" && (typeof v !== "object" || v?._bsontype)) put(d, k, v);
      rows(c).push(d);
    }
    const before = d && !inserted ? clone(d) : null;
    if (d) change(d, u, Boolean(inserted), o.arrayFilters);
    return { d, before };
  };
  const fake: Record<string, (this: any, ...a: any[]) => any> = {
    find(q, o: Doc = {}) {
      let r = rows(this).filter((d) => matches(d, q));
      for (const [k, dir] of Object.entries(o.sort instanceof Map ? Object.fromEntries(o.sort) : o.sort || {}).reverse())
        r = [...r].sort((a, b) => (plain(at(a, k)) < plain(at(b, k)) ? -1 : 1) * Number(dir));
      r = r.slice(o.skip || 0, o.limit ? (o.skip || 0) + o.limit : undefined);
      return { toArray: async () => r.map((d) => pick(d, o.projection)) };
    },
    async findOne(q, o) {
      return (await fake.find.call(this, q, { ...o, limit: 1 }).toArray())[0] ?? null;
    },
    async insertOne(d) {
      rows(this).push(clone(d));
      return { insertedId: d._id, acknowledged: true };
    },
    async updateOne(q, u, o) {
      const { d } = upsert(this, q, u, o);
      return { acknowledged: true, matchedCount: d ? 1 : 0, modifiedCount: d ? 1 : 0 };
    },
    async updateMany(q, u, o: Doc = {}) {
      const hit = rows(this).filter((d) => matches(d, q));
      hit.forEach((d) => change(d, u, false, o.arrayFilters));
      return { acknowledged: true, matchedCount: hit.length, modifiedCount: hit.length };
    },
    async findOneAndUpdate(q, u, o: Doc = {}) {
      const { d, before } = upsert(this, q, u, o);
      return o.returnDocument === "after" ? (d ? pick(d, o.projection) : null) : before;
    },
    async deleteOne(q) {
      const i = rows(this).findIndex((d) => matches(d, q));
      if (i >= 0) rows(this).splice(i, 1);
      return { acknowledged: true, deletedCount: i >= 0 ? 1 : 0 };
    },
    async countDocuments(q) {
      return rows(this).filter((d) => matches(d, q)).length;
    },
  };
  const native = Object.getPrototypeOf(Member.collection);
  Object.assign(native, fake);
  mongoose.set("autoIndex", false);

  const orders: Record<string, { amount: number; notes?: Doc }> = {};
  (razorpayInstance.orders as any).fetch = async (id: string) => ({ id, ...orders[id], amount: (orders[id]?.amount || 0) * 100 });

  const app = express();
  const servePort = Number(process.argv.find((a) => a.startsWith("--serve="))?.split("=")[1]) || 0;
  if (servePort) app.use((await import("cors")).default());
  app.use(express.json());
  app.use("/api", apiRouter);
  const server = app.listen(servePort, "127.0.0.1");
  await new Promise((ready) => server.once("listening", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  let ip = 0;
  const call = async (method: string, path: string, body?: any, token?: string) => {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.0.0.${ip++ % 250}`, ...(token ? { "X-Member-Token": token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, ...((await res.json()) as Doc) } as any;
  };
  let failed = 0;
  let count = 0;
  const check = (name: string, got: any, want: any) => {
    count++;
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
  };

  let pay = 0;
  const signed = (amount: number, notes?: Doc) => {
    const id = `pay_${++pay}`;
    orders[`order_${pay}`] = { amount, notes };
    return {
      razorpay_order_id: `order_${pay}`,
      razorpay_payment_id: id,
      razorpay_signature: crypto.createHmac("sha256", "local_secret").update(`order_${pay}|${id}`).digest("hex"),
    };
  };
  const donate = (fullName: string, phone: string, email: string, amount: number, recognition: string, extra: Doc = {}, meta: Doc = {}) =>
    call("POST", "/verify-payment", {
      ...signed(amount),
      donationData: {
        donorName: meta.legalName || fullName, donorType: "Individual", email, phone, city: "Patna", state: "Bihar",
        financialType: "Education", amount, isPublicConsent: recognition === "public", websiteConsent: recognition === "public" ? "Yes" : "No",
        ...extra, metadata: { source: "donation-form-v2", fullName, recognition, ...meta },
      },
    });
  const join = (name: string, phone: string, email: string, consentDisplay: string) =>
    call("POST", "/verify-payment", {
      ...signed(4800, { isMembership: true, category: "Blue", years: 2 }),
      memberData: { fullName: name, category: "Blue", membershipPeriod: 2, email, phone, state: "Bihar", district: "Darbhanga", consentDisplay },
    });
  const directory = async () => {
    invalidateCache("all");
    return call("GET", "/community/directory");
  };

  const P = "9876543210";
  const E = "asha@example.com";

  // ── One name per person ──
  const first = await donate("Asha Verma", P, E, 3000, "public");
  check("first donation keeps the typed name", [first.status, first.accountName, first.entity?.donorName], [200, "Asha Verma", "Asha Verma"]);
  const second = await donate("Someone Else", `${P}`, "new@example.com", 4000, "public");
  check("same mobile, other name: account name is used", second.accountName, "Asha Verma");
  const byMail = await donate("A. Verma", "9000000001", E.toUpperCase(), 1000, "anonymous");
  check("same email, other mobile: account name is used", byMail.accountName, "Asha Verma");
  const joined = await join("Wrong Name", P, E, "public");
  check("membership uses the account name", [joined.status, joined.entity?.name], [200, "Asha Verma"]);
  const taxed = await donate("Asha Verma", P, E, 500, "public", { taxExemption: true, pan: "ABCPV1234F" }, { legalName: "ASHA KUMARI VERMA" });
  check("tax receipt keeps the PAN name, account name beside it", [taxed.entity?.donorName, taxed.accountName], ["ASHA KUMARI VERMA", "Asha Verma"]);
  const corporate = await call("POST", "/verify-payment", {
    ...signed(60000),
    donationData: { donorName: "Verma Traders", donorType: "Corporate", email: E, phone: P, city: "Patna", state: "Bihar", financialType: "Healthcare", amount: 60000, isPublicConsent: true, metadata: { source: "x", recognition: "public" } },
  });
  const { LedgerEntry } = await import("../models/LedgerEntry.js");
  const ledger = () => rows(LedgerEntry.collection).filter((e) => e.sourceType === "donation").map((e) => e.amountPaise / 100);
  check("every online donation is in the ledger once", ledger(), [3000, 4000, 1000, 500, 60000]);
  check("an organisation's donation keeps the organisation's name", corporate.entity?.donorName, "Verma Traders");
  const masked = await donate("R••• K•••", "9111111111", "ravi@example.com", 100, "private");
  check("a masked name is never saved", masked.accountName, "Supporter");

  // ── Lookup ──
  const guest = await call("POST", "/members/account-lookup", { phone: P });
  check("visitor sees only a masked name", [guest.known, guest.owner, guest.name], [true, false, "A••• V••••"]);
  check("unknown number", (await call("POST", "/members/account-lookup", { phone: "9222222222", email: "no@example.com" })).known, false);
  const memberDoc: any = await Member.findOne({ phone: P });
  const memberToken = signMemberSession(String(memberDoc._id), memberDoc.memberNo);
  check("signed-in owner sees the full name", (await call("POST", "/members/account-lookup", { phone: P }, memberToken)).name, "Asha Verma");
  check("another person's session does not", (await call("POST", "/members/account-lookup", { phone: P }, signDonorSession({ phone: "9111111111" }))).owner, false);

  // ── Webhook before the browser ──
  const hook = { event: "payment.captured", payload: { payment: { entity: { id: "pay_hook", order_id: "order_hook", amount: 70000, email: E, contact: `+91${P}`, notes: { purpose: "donation", phone: P, email: E, donorType: "Individual", financialType: "Education" } } } } };
  const raw = JSON.stringify(hook);
  const hooked = await fetch(`${base}/payment/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-razorpay-event-id": "evt_1", "x-razorpay-signature": crypto.createHmac("sha256", "local_hook").update(raw).digest("hex") },
    body: raw,
  });
  const hookDoc: any = await Donation.findOne({ razorpayPaymentId: "pay_hook" });
  check("webhook record gets the account name", [hooked.status, hookDoc?.donorName], [200, "Asha Verma"]);

  // ── Community list ──
  await SiteSetting.updateOne(
    { key: "community_directory" },
    { $set: { "data.spotlight": [
      { id: "v1", name: "Imran", type: "volunteer", role: "Teacher", location: "Patna", isPublicConsent: true },
      { id: "v2", name: "Hidden Partner", type: "partner", role: "NGO", isPublicConsent: false },
      { id: "dir-old", name: "Old Copy", type: "donor", role: "x", receiptNo: "REC-1", personKey: "secret", isPublicConsent: true },
    ] } },
    { upsert: true }
  );
  let dir = await directory();
  const asha = dir.data.find((p: any) => p.name === "Asha Verma");
  check("member and donor in one card with both roles", asha?.roles, ["member", "donor"]);
  check("public donations counted (3000, 4000, 500), level by the largest one", [asha?.donor.donations, asha?.donor.level], [3, "General"]);
  check("counts come from the same list", dir.counts, { total: 4, members: 1, donors: 3, partners: 0, volunteers: 1 });
  const anon = dir.data.find((p: any) => p.anonymous);
  check("anonymous card has no details", Object.keys(anon).sort(), ["anonymous", "donor", "id", "name", "roles"]);
  const text = JSON.stringify(dir);
  check("no contacts, amounts, receipts or staff notes in public", /9876543210|example\.com|totalDonated|REC-|personKey|hidden|KUMARI/i.test(text), false);
  check("organisation card", dir.data.find((p: any) => p.organisation)?.name, "Verma Traders");
  const settings = await call("GET", "/settings");
  check("public settings carry only hand-made shown cards", settings.data.community_directory.spotlight.map((c: any) => c.id), ["v1"]);
  check("raw settings too", /personKey|Hidden Partner/.test(JSON.stringify(settings)), false);

  const { listDonors } = await import("../controllers/donationController.js");
  let donorList: any;
  await listDonors(
    { query: { search: "asha" }, adminUser: { permissionsSet: new Set(["*"]) } } as any,
    { json: (b: any) => (donorList = b), status: () => ({ json: (b: any) => (donorList = b) }) } as any
  );
  check(
    "staff donor list: one row for the person, everything added up",
    donorList.data?.map((d: any) => [d.donorName, d.donations, d.totalAmount]),
    // The organisation shares her email, so the search finds it too, as its own row.
    [["Verma Traders", 1, 60000], ["Asha Verma", 5, 9200]]
  );

  // ── Staff hide and show ──
  const { setPersonHidden } = await import("../services/communityDirectoryService.js");
  const shown = async () => (await directory()).data.some((p: any) => p.name === "Asha Verma");
  check("staff hide returns the name", await setPersonHidden(asha.id, true), "Asha Verma");
  check("hidden person is gone", await shown(), false);
  await setPersonHidden(asha.id, false);
  check("shown again", await shown(), true);
  const oldCard = { id: "old", name: "Asha", type: "donor", receiptNo: second.entity.receiptNo, isPublicConsent: false };
  const setting: any = await SiteSetting.findOne({ key: "community_directory" });
  await SiteSetting.updateOne({ key: "community_directory" }, { $set: { "data.spotlight": [...setting.data.spotlight, oldCard] } });
  check("a card staff hid earlier keeps the person hidden", await shown(), false);
  await setPersonHidden(asha.id, false);
  check("showing them clears that too", await shown(), true);
  check("hiding needs staff sign-in", (await call("PUT", `/community/directory/${asha.id}`, { hidden: true })).status, 401);
  check("unknown person", await setPersonHidden("nope", true), null);

  // ── My Account ──
  const profile = await call("GET", "/members/profile/me", undefined, memberToken);
  check("account name and mixed visibility", profile.data.account, { name: "Asha Verma", visibility: "mixed", roles: [{ role: "member", visibility: "public" }, { role: "donor", visibility: "mixed" }], photoUrl: "", canRename: true, phone: profile.data.member.phone, email: profile.data.member.email });
  check("verifications hold certificates only", [...new Set(profile.data.verifications.map((v: any) => v.documentType))], ["membership_certificate", "programme_certificate"]);
  check("membership receipt data", [profile.data.member.receipt?.amount, profile.data.member.receipt?.years, profile.data.member.receipt?.type], [4800, 2, "New Membership"]);
  for (const v of profile.data.verifications) {
    const found = await call("GET", `/verify/${v.documentNo}`);
    if (!found.verified) check(`${v.documentNo} verifies`, found, true);
  }
  check("every listed certificate verifies", true, true);

  check("renaming needs a sign-in", (await call("PUT", "/members/me", { name: "Thief" })).status, 401);
  check("a name with digits is refused", (await call("PUT", "/members/me", { name: "Asha 123" }, memberToken)).status, 400);
  const renamed = await call("PUT", "/members/me", { name: "  Asha   Sinha ", visibility: "public" }, memberToken);
  check("rename and visibility saved", renamed.status, 200);
  dir = await directory();
  const sinha = dir.data.find((p: any) => p.name === "Asha Sinha");
  check("new name everywhere, all donations now public", [sinha?.roles, sinha?.donor.donations, dir.data.some((p: any) => p.anonymous)], [["member", "donor"], 5, false]);
  const taxDoc: any = await Donation.findOne({ pan: "ABCPV1234F" });
  check("PAN receipt name untouched", taxDoc.donorName, "ASHA KUMARI VERMA");
  check("organisation untouched", dir.data.some((p: any) => p.name === "Verma Traders"), true);
  check("issued card keeps the name it was issued with", (await call("GET", `/verify/${memberDoc.memberNo}`)).data.issuedTo, "Asha Verma");
  check("next donation follows the new name", (await donate("Asha Verma", P, E, 50, "private")).accountName, "Asha Sinha");
  await call("PUT", "/members/me", { visibility: "private" }, memberToken);
  dir = await directory();
  check("private: gone from the list and the counts", [dir.data.some((p: any) => p.name === "Asha Sinha"), dir.counts.members], [false, 0]);

  // ── Donor without membership ──
  await donate("Ravi Kumar", "9333333333", "ravi.k@example.com", 200, "private");
  const donorToken = signDonorSession({ phone: "9333333333" });
  check("donor renames and goes public", (await call("PUT", "/members/me", { name: "Ravi K Singh", visibility: "public" }, donorToken)).status, 200);
  dir = await directory();
  check("donor listed under the new name", dir.data.some((p: any) => p.name === "Ravi K Singh"), true);

  // ── Approved volunteers and mentors ──
  const { updateApplicationStatus } = await import("../controllers/applicationController.js");
  const apply = (type: string, fullName: string, phone: string, recognition: string, extra: Doc = {}) =>
    call("POST", "/applications", {
      type, fullName, phone, email: `${phone}@example.com`, city: "Patna", state: "Bihar", selectedSectors: ["Education & Learning"], formData: { recognition, ...extra },
    });
  const decide = async (id: string, status: string) => {
    let out: any;
    const doc: any = await Application.findOne({ applicationId: id });
    const reply = { json: (b: any) => (out = b), status: () => reply } as any;
    await updateApplicationStatus({ params: { id: String(doc._id) }, body: { status }, adminUser: { permissionsSet: new Set(["*"]) } } as any, reply);
    return out.message;
  };
  const listed = async (name: string) => (await directory()).data.find((p: any) => p.name === name);
  const applied = await apply("volunteer", "Sana Khan", "9777777771", "public");
  check("volunteer applies", applied.status, 201);
  check("not listed before approval", await listed("Sana Khan"), undefined);
  check("approval says where it shows", await decide(applied.applicationId, "Approved"), "Application status updated to Approved. Now listed on the community page.");
  const sana = await listed("Sana Khan");
  check("approved volunteer is listed with name and area only", [sana?.roles, sana?.service?.areas, sana?.location || ""], [["volunteer"], ["Education & Learning"], ""]);
  check("no contact or reference in public", /9777777771|ISLAH-VOL/.test(JSON.stringify(await directory())), false);
  const shy = await apply("volunteer", "Private Person", "9777777772", "private");
  check("private choice is respected", [/did not choose/.test(await decide(shy.applicationId, "Approved")), await listed("Private Person")], [true, undefined]);
  const minor = await apply("volunteer", "Young Person", "9777777773", "public", { ageGroup: "Under 18" });
  check("under 18 is never listed", [/under 18/.test(await decide(minor.applicationId, "Approved")), await listed("Young Person")], [true, undefined]);
  const otherName = await apply("mentor", "R. Singh", "9333333333", "public");
  check("another name on a used mobile is refused", [otherName.status, otherName.code], [409, "NAME_MISMATCH"]);
  const donorMentor = await apply("mentor", "ravi k. singh", "9333333333", "public");
  await decide(donorMentor.applicationId, "Approved");
  check("a donor who becomes a mentor is one card", (await listed("Ravi K Singh"))?.roles, ["donor", "mentor"]);

  // ── Approved partners and sponsors ──
  const company = await apply("partner", "Contact Person", "9777777781", "public", {
    partnerType: "Company / Corporate", displayName: "Acme Ltd", logoConsent: false, documents: { logoFile: { url: "https://e.com/logo.png" } },
  });
  await decide(company.applicationId, "Approved");
  const acme = await listed("Acme Ltd");
  check("approved company is listed under its display name", [acme?.roles, acme?.organisation, acme?.category], [["partner"], true, "Partner"]);
  check("no contact person, and no logo without permission", /Contact Person|logo\.png/.test(JSON.stringify(await directory())), false);
  const quiet = await apply("sponsor", "Quiet Sponsor", "9777777782", "anonymous", { sponsorType: "Individual Sponsor" });
  await decide(quiet.applicationId, "Approved");
  check("anonymous sponsor has no name on the site", await listed("Quiet Sponsor"), undefined);
  const sanaToken = signDonorSession({ phone: "9777777771" });
  const sanaProfile = await call("GET", "/members/profile/me", undefined, sanaToken);
  check("volunteer without donations has an account", [sanaProfile.data?.account, sanaProfile.data?.applications.map((a: any) => a.status)], [{ name: "Sana Khan", visibility: "public", roles: [{ role: "volunteer", visibility: "public" }], photoUrl: "", canRename: true, phone: "9777777771", email: "9777777771@example.com" }, ["Approved"]]);
  await call("PUT", "/members/me", { name: "Sana Parveen", visibility: "private" }, sanaToken);
  check("volunteer can leave the list", [await listed("Sana Khan"), await listed("Sana Parveen")], [undefined, undefined]);
  await call("PUT", "/members/me", { visibility: "public" }, sanaToken);
  check("and return under the new name", (await listed("Sana Parveen"))?.roles, ["volunteer"]);
  await decide(applied.applicationId, "Archived");
  check("archived volunteer leaves the list", await listed("Sana Parveen"), undefined);
  await decide(applied.applicationId, "Approved");

  // ── Receipt for a membership paid before payments were kept ──
  (razorpayInstance.payments as any).fetch = async () => ({ status: "captured", amount: 360000, created_at: 1794045600 });
  const old = await Member.create({
    memberNo: "ISLAH-GR-2026-900", name: "Old Renewal", category: "Green", annualFee: 500, membershipPeriod: 1, phone: "9888888881", email: "old@example.com", state: "Bihar", district: "Patna",
    validFrom: new Date("2026-11-07"), validTill: new Date("2028-10-31T18:29:59.999Z"), receiptNo: "OLD-5", transactionId: "pay_old", consentDisplay: "private",
  } as any);
  const oldProfile = await call("GET", "/members/profile/me", undefined, signMemberSession(String(old._id), old.memberNo));
  const r = oldProfile.data.member.receipt;
  check("old renewal gets its receipt from Razorpay", [r?.type, r?.amount, r?.years, r?.from?.slice(0, 7)], ["Renewal", 3600, 1, "2027-11"]);
  check("and it is kept", ((await Member.findById(old._id)) as any).lastPayment?.amount, 3600);

  // ── OTP: Turnstile and limits kept in the database ──
  const { clientNetwork, waitText } = await import("../services/sharedRateLimit.js");
  const limits = () => (db.ratelimits ??= []);
  const otp = async (identifier: string, from: string, turnstileToken: string | undefined = "demo-token", path = "send-otp", extra: Doc = {}, token = "") => {
    const res = await fetch(`${base}/members/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": from, ...(token ? { "X-Member-Token": token } : {}) },
      body: JSON.stringify({ identifier, turnstileToken, ...extra }),
    });
    return { status: res.status, ...((await res.json()) as Doc) } as any;
  };
  const cooled = () => (db.otps || []).forEach((o) => (o.lastSentAt = new Date(0)));
  process.env.TURNSTILE_SECRET_KEY = "2x0000000000000000000000000000000AA"; // Cloudflare's always-fails key
  check("no code without a Turnstile token", (await otp("9888888881", "20.0.0.1", "")).status, 400);
  check("no code when Turnstile says no", (await otp("9888888881", "20.0.0.1")).status, 403);
  check("refused bots use up nobody's limit", [limits().length, (db.otps || []).length], [0, 0]);
  process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";
  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) {
    cooled();
    statuses.push((await otp(["9888888881", "ISLAH-GR-2026-900", "old@example.com"][i % 3], `20.0.1.${i}`)).status);
  }
  check("one person: 5 codes an hour, from any network and with any identifier", statuses, [200, 200, 200, 200, 200, 429]);
  check("quick second request waits", [(await otp("9333333333", "20.0.2.1")).status, (await otp("9333333333", "20.0.2.2")).status], [200, 429]);
  const wall: any[] = [];
  for (let i = 0; i < 16; i++) wall.push(await otp(`90000000${10 + i}`, "20.0.3.1"));
  check("one network trying many numbers is stopped", [wall[14].status, wall[15].status, wall[15].retryAfterSeconds > 0], [404, 429, true]);
  const signedIn = await otp("9333333333", "20.0.2.3", "", "verify-otp", { code: "123456" });
  check("the right code still signs in", [signedIn.status, Boolean(signedIn.token)], [200, true]);
  const oldToken = signMemberSession(String(old._id), old.memberNo);
  const changes: number[] = [];
  for (let i = 0; i < 6; i++) changes.push((await otp("", `20.0.4.${i}`, "demo-token", "send-otp", { purpose: "verify_phone", phone: `700000000${i}` }, oldToken)).status);
  check("a signed-in member cannot send codes to many numbers", changes, [200, 200, 200, 200, 200, 429]);
  const guesses = [];
  for (let i = 0; i < 41; i++) guesses.push((await otp("9888888881", "20.0.5.1", "", "verify-otp", { code: "000000" })).status);
  check("wrong codes from one network are stopped", [guesses[39], guesses[40]], [400, 429]);
  check("numbers and addresses are not stored in the counters", /9888888881|20\.0\./.test(JSON.stringify(limits())), false);
  const net = (ip: string) => clientNetwork({ headers: { "x-forwarded-for": ip } } as any);
  check("one IPv6 home counts as one network", [net("2401:4900:1c2a:0b3d:1:2:3:4") === net("2401:4900:1c2a:b3d::9"), net("2401:4900:1c2a:b3e::9") === net("2401:4900:1c2a:b3d::9"), net("::ffff:1.2.3.4")], [true, false, "1.2.3.4"]);
  check("waiting time in words", [waitText(30), waitText(600), waitText(3500), waitText(9000)], ["30 seconds", "10 minutes", "59 minutes", "3 hours"]);
  db.ratelimits = [];

  // ── Verification of registrations and expiry month ──
  await Application.create([
    { applicationId: "ISLAH-VOL-2025-0001", type: "volunteer", fullName: "Imran Ali", email: "i@example.com", phone: "9444444444", status: "Approved" },
    { applicationId: "ISLAH-CAR-2026-0001", type: "career", fullName: "Job Seeker", email: "j@example.com", phone: "9555555555", status: "Approved" },
    { applicationId: "ISLAH-VOL-2025-0002", type: "volunteer", fullName: "Not Yet", email: "n@example.com", phone: "9666666666", status: "Pending" },
  ]);
  const vol = await call("GET", "/verify/islah-vol-2025-0001");
  check("approved volunteer verifies", [vol.verified, vol.data?.title, vol.data?.issuedTo], [true, "Registered Volunteer", "Imran Ali"]);
  check("pending volunteer and job applicant do not", [(await call("GET", "/verify/ISLAH-VOL-2025-0002")).status, (await call("GET", "/verify/ISLAH-CAR-2026-0001")).status], [404, 404]);
  check("expiry saved at 23:59 UTC reads as the last day of that month", formatValidTill(new Date("2028-10-31T23:59:59.999Z")), "31 October 2028");
  check("expiry saved in IST reads as the last day of that month", formatValidTill(new Date("2028-10-31T18:29:59.999Z")), "31 October 2028");
  check("a donation cannot be recorded without payment", (await call("POST", "/donations", { donorName: "x" })).status, 401);

  // Donors recorded without contact details share stand-in values and must stay separate people.
  const { realEmail, realPhone } = await import("../services/accountService.js");
  check("stand-in contacts are not a person", ["9999999999", "+91 0000000000"].map(realPhone).concat(["offline-donor@islahwelfare.org", "direct-bank@islahwelfare.org"].map(realEmail)), ["", "", "", ""]);
  check("real contacts are kept", [realPhone("+91 98765 43210"), realEmail(" A@Example.com ")], ["9876543210", "a@example.com"]);
  const offline = { donorType: "Individual", phone: "0000000000", email: "offline-donor@islahwelfare.org", financialType: "General", amount: 500, paymentMode: "Cash", paymentStatus: "Success", websiteConsent: "Yes", isPublicConsent: true, transactionId: "CASH" };
  await Donation.create([
    { ...offline, receiptNo: "ISLAH/RCPT/2026-27/900001", donorName: "Offline Donor One" },
    { ...offline, receiptNo: "ISLAH/RCPT/2026-27/900002", donorName: "Offline Donor Two" },
  ] as any);
  invalidateCache("all");
  const offlineNames = (await call("GET", "/community/directory")).data.map((p: any) => p.name).filter((n: string) => n.startsWith("Offline Donor")).sort();
  check("two offline donors are two people", offlineNames, ["Offline Donor One", "Offline Donor Two"]);

  if (servePort) {
    await call("PUT", "/members/me", { visibility: "public" }, memberToken);
    invalidateCache("all");
    const { Admin } = await import("../models/Admin.js");
    const { signToken } = await import("../utils/authUtils.js");
    const admin = await Admin.create({ name: "Test Admin", email: "admin@example.com", passwordHash: "x", password: "x", role: "super_admin", roles: ["super_admin"], isActive: true } as any);
    console.log(JSON.stringify({ member: memberToken, memberNo: memberDoc.memberNo, donor: donorToken, volunteer: sanaToken, admin: signToken({ adminId: String(admin._id), email: admin.email, role: "super_admin", tokenVersion: 0 } as any) }));
    console.log(`Serving test data on http://127.0.0.1:${servePort}/api`);
    return;
  }
  server.close();
  console.log(`\n${count - failed} of ${count} passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
