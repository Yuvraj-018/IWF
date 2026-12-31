import crypto from "crypto";
import type mongoose from "mongoose";
import { Application } from "../models/Application.js";
import { AUDIENCES, Audience, BroadcastCampaign, BroadcastRecipient, EmailOptOut, IBroadcastCampaign } from "../models/BroadcastCampaign.js";
import { Contact } from "../models/Contact.js";
import { Donation } from "../models/Donation.js";
import { Member } from "../models/Member.js";
import { COUNTED_DONATIONS, realEmail } from "./accountService.js";
import { openBulkMailer, sendBroadcastEmail } from "./emailService.js";

/** One request sends for this long, then the CMS asks for the next part: servers stop requests that run long. */
const BATCH_MS = 8_000;
const BATCH_MAX = 60;
const AT_ONCE = 3;
/** An email still "sending" after this was cut off by the server. */
const CUT_OFF_MS = 3 * 60_000;

const approved = (type: any): [any, any, string] => [Application, { type, status: "Approved" }, "$fullName"];
const SOURCES: Record<Audience, () => [any, Record<string, any>, string]> = {
  enquiries: () => [Contact, { status: { $ne: "Archived" } }, "$name"],
  donors: () => [Donation, COUNTED_DONATIONS, "$donorName"],
  members: () => [Member, { status: "Active", validTill: { $gte: new Date() } }, "$name"],
  volunteers: () => approved("volunteer"),
  mentors: () => approved("mentor"),
  partners: () => approved({ $in: ["partner", "sponsor"] }),
};

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

async function peopleIn(audience: Audience): Promise<Map<string, string>> {
  const [model, match, name] = SOURCES[audience]();
  const rows: { _id: string; name?: string }[] = await model.aggregate([
    { $match: match },
    { $sort: { createdAt: 1 } },
    { $group: { _id: { $toLower: { $trim: { input: { $ifNull: ["$email", ""] } } } }, name: { $last: name } } },
  ]);
  return new Map(rows.filter((r) => EMAIL.test(realEmail(r._id))).map((r) => [r._id, r.name || ""]));
}

/** Everybody in the chosen groups once, without those who unsubscribed. */
export async function recipientsOf(audiences: Audience[]): Promise<Map<string, string>> {
  const all = new Map<string, string>();
  for (const people of await Promise.all(audiences.map(peopleIn))) for (const [email, name] of people) if (!all.get(email)) all.set(email, name);
  for (const { email } of await EmailOptOut.find().select("email").lean<{ email: string }[]>()) all.delete(email);
  return all;
}

/** How many people each group reaches, and the chosen groups together. */
export async function audienceSizes(chosen: Audience[]) {
  const [groups, optedOut, total] = await Promise.all([
    Promise.all(AUDIENCES.map((a) => recipientsOf([a]).then((p) => [a, p.size] as const))),
    EmailOptOut.countDocuments(),
    chosen.length ? recipientsOf(chosen).then((p) => p.size) : 0,
  ]);
  return { groups: Object.fromEntries(groups), optedOut, total };
}

const secret = () => process.env.OTP_SECRET || process.env.JWT_SECRET || "islah-broadcast";
const unsubscribeToken = (id: string) => crypto.createHmac("sha256", secret()).update(`unsubscribe:${id}`).digest("hex").slice(0, 32);
const unsubscribeUrl = (apiBase: string, id: string) => `${apiBase}/unsubscribe?r=${id}&t=${unsubscribeToken(id)}`;

/** The person behind an unsubscribe link, or null when the link was changed. */
export async function unsubscribeEmailOf(id: unknown, token: unknown): Promise<string | null> {
  if (typeof id !== "string" || typeof token !== "string" || !/^[a-f0-9]{24}$/.test(id)) return null;
  const right = Buffer.from(unsubscribeToken(id));
  const given = Buffer.from(token);
  if (given.length !== right.length || !crypto.timingSafeEqual(given, right)) return null;
  const row = await BroadcastRecipient.findById(id).select("email").lean();
  return row?.email || null;
}

/** The mail server refuses everything for now (daily limit, wrong password, no connection), not just this address. */
const stopsAll = (err: any) =>
  ["EAUTH", "ECONNECTION", "ESOCKET", "ETIMEDOUT", "EDNS", "ECONNREFUSED"].includes(err?.code) ||
  [421, 450, 451, 454].includes(err?.responseCode) ||
  /limit|quota|too many|rate|unusual sending/i.test(String(err?.response || ""));

const whyStopped = (err: any) =>
  err?.code === "EAUTH"
    ? "The mailbox refused the login. Check the mailbox password in the server settings."
    : /limit|quota|too many|rate|unusual sending/i.test(String(err?.response || ""))
      ? "The mailbox has reached its sending limit. Continue tomorrow; nobody gets the email twice."
      : "The mail server did not answer. Continue in a few minutes; nobody gets the email twice.";

/** Sends the next part. Two people pressing at once share the work: each address is claimed before it is sent. */
export async function sendNextPart(campaign: IBroadcastCampaign, apiBase: string) {
  const id = campaign._id as mongoose.Types.ObjectId;
  await BroadcastRecipient.updateMany(
    { campaign: id, status: "sending", at: { $lt: new Date(Date.now() - CUT_OFF_MS) } },
    { $set: { status: "unsure", error: "Cut off while sending; it may have arrived" } }
  );
  const until = Date.now() + BATCH_MS;
  let left = BATCH_MAX;
  let stopped: any = null;
  const mailer = openBulkMailer(AT_ONCE);
  const worker = async () => {
    while (!stopped && left-- > 0 && Date.now() < until) {
      const person = await BroadcastRecipient.findOneAndUpdate(
        { campaign: id, status: "pending" },
        { $set: { status: "sending", at: new Date() } },
        { returnDocument: "after" }
      ).lean();
      if (!person) return;
      const settle = (status: string, error?: string) =>
        BroadcastRecipient.updateOne({ _id: person._id }, { $set: { status, at: new Date(), ...(error ? { error } : {}) }, ...(error ? {} : { $unset: { error: 1 } }) });
      if (await EmailOptOut.exists({ email: person.email })) {
        await settle("skipped");
        continue;
      }
      try {
        await sendBroadcastEmail(mailer, person.email, { ...contentOf(campaign), name: person.name, unsubscribeUrl: unsubscribeUrl(apiBase, String(person._id)) });
        await settle("sent");
      } catch (err: any) {
        if (stopsAll(err)) {
          stopped = err;
          await settle("pending");
        } else await settle("failed", String(err?.response || err?.message || "Not accepted").slice(0, 200));
        console.error("broadcast: not sent:", err?.code, err?.responseCode);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    mailer.close();
  }
  return progress(id, stopped ? whyStopped(stopped) : undefined);
}

export const contentOf = (c: Pick<IBroadcastCampaign, "title" | "message" | "link">) => ({ title: c.title, message: c.message, link: c.link?.url ? { label: c.link.label, url: c.link.url } : undefined });

/** Counts what has happened and saves it on the broadcast. */
export async function progress(id: mongoose.Types.ObjectId, pausedReason?: string) {
  const rows = await BroadcastRecipient.aggregate([{ $match: { campaign: id } }, { $group: { _id: "$status", n: { $sum: 1 } } }]);
  const n = (status: string) => rows.find((r) => r._id === status)?.n || 0;
  const waiting = n("pending") + n("sending");
  const failed = n("failed") + n("unsure");
  const status = waiting ? (n("sent") || pausedReason ? "Sending" : "Queued") : n("sent") || !failed ? "Delivered" : "Failed";
  return BroadcastCampaign.findByIdAndUpdate(
    id,
    {
      $set: { sentCount: n("sent"), failedCount: failed, status, ...(pausedReason ? { pausedReason } : {}), ...(waiting ? {} : { finishedAt: new Date() }) },
      ...(pausedReason ? {} : { $unset: { pausedReason: 1 } }),
    },
    { returnDocument: "after" }
  ).lean();
}
