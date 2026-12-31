import { Request, Response } from "express";
import { readPagination, paginationMeta } from "../utils/pagination.js";
import { AUDIENCES, Audience, BroadcastCampaign, BroadcastRecipient, EmailOptOut } from "../models/BroadcastCampaign.js";
import { RbacRequest } from "../middlewares/rbac.js";
import { getActor, logAudit } from "../services/auditService.js";
import { audienceSizes, contentOf, progress, recipientsOf, sendNextPart, unsubscribeEmailOf } from "../services/broadcastService.js";
import { isEmailConfigured, openBulkMailer, sendBroadcastEmail } from "../services/emailService.js";

const NAMES: Record<Audience, string> = {
  enquiries: "Enquiries",
  donors: "Donors",
  members: "Active members",
  volunteers: "Volunteers",
  mentors: "Mentors",
  partners: "Partners & sponsors",
};
const NO_MAILBOX = "Email is not set up on the server yet, so nothing can be sent.";

/** Address of this API as the outside world reaches it, for the unsubscribe link. */
const apiBase = (req: Request) =>
  `${String(req.headers["x-forwarded-proto"] || req.protocol).split(",")[0].trim()}://${req.get("x-forwarded-host") || req.get("host")}/api`;

const readAudiences = (value: unknown): Audience[] => AUDIENCES.filter((a) => (Array.isArray(value) ? value : String(value || "").split(",")).includes(a));

/** Subject, message and button as staff wrote them, or what is wrong with them. */
function readContent(body: any): { error: string } | ReturnType<typeof contentOf> {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const title = text(body?.title).replace(/\s+/g, " ");
  const message = text(body?.message).replace(/\r\n/g, "\n");
  const url = text(body?.link?.url);
  if (!title || !message) return { error: "Please write a subject and a message." };
  if (title.length > 150) return { error: "The subject is too long (150 characters at most)." };
  if (message.length > 10000) return { error: "The message is too long (10,000 characters at most)." };
  if (url && !(/^https?:\/\/[^\s"<>]+$/i.test(url) && URL.canParse(url))) return { error: "The button link must be a full address starting with https://" };
  return { title, message, link: url ? { url, label: text(body?.link?.label).slice(0, 60) || "Read more" } : undefined };
}

export async function listBroadcasts(req: RbacRequest, res: Response): Promise<void> {
  try {
    const paging = readPagination(req);
    if (!paging) {
      const data = await BroadcastCampaign.find({}).sort({ createdAt: -1 }).limit(100).lean();
      res.json({ success: true, data });
      return;
    }
    const [data, total] = await Promise.all([
      BroadcastCampaign.find({}).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean(),
      BroadcastCampaign.countDocuments({}),
    ]);
    res.json({ success: true, data, pagination: paginationMeta(paging, total) });
  } catch (error) {
    console.error("listBroadcasts error:", error);
    res.status(500).json({ success: false, message: "Failed to load broadcast history." });
  }
}

/** Number of people in each group; ?groups=donors,members adds how many those are together. */
export async function getAudiences(req: RbacRequest, res: Response): Promise<void> {
  try {
    res.json({ success: true, data: { ...(await audienceSizes(readAudiences(req.query.groups))), emailReady: isEmailConfigured() } });
  } catch (error) {
    console.error("getAudiences error:", error);
    res.status(500).json({ success: false, message: "Could not count the recipients." });
  }
}

/** The email as it will look, to the signed-in staff member only. */
export async function sendTestBroadcast(req: RbacRequest, res: Response): Promise<void> {
  const content = readContent(req.body);
  if ("error" in content) {
    res.status(400).json({ success: false, message: content.error });
    return;
  }
  if (!isEmailConfigured()) {
    res.status(503).json({ success: false, message: NO_MAILBOX });
    return;
  }
  const { email, name } = getActor(req);
  const mailer = openBulkMailer(1);
  try {
    await sendBroadcastEmail(mailer, email, { ...content, title: `[Test] ${content.title}`, name });
    res.json({ success: true, message: `Test email sent to ${email}` });
  } catch (error) {
    console.error("sendTestBroadcast error:", error);
    res.status(502).json({ success: false, message: "The mail server did not accept the test email." });
  } finally {
    mailer.close();
  }
}

/** Saves the broadcast with its list of people. Nothing is sent until sendBroadcast is called. */
export async function createBroadcast(req: RbacRequest, res: Response): Promise<void> {
  try {
    const content = readContent(req.body);
    const audiences = readAudiences(req.body?.audiences);
    if ("error" in content || !audiences.length) {
      res.status(400).json({ success: false, message: "error" in content ? content.error : "Please choose who should get the email." });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({ success: false, message: NO_MAILBOX });
      return;
    }
    const people = await recipientsOf(audiences);
    if (!people.size) {
      res.status(400).json({ success: false, message: "There is nobody with an email address in the chosen groups." });
      return;
    }
    // The number staff agreed to on the screen. More people since then: ask again.
    const agreed = Number(req.body?.expectedRecipients);
    if (Number.isFinite(agreed) && people.size > agreed) {
      res.status(409).json({ success: false, message: `The groups now have ${people.size} people, not ${agreed}. Please check and send again.`, total: people.size });
      return;
    }

    const campaign = await BroadcastCampaign.create({
      ...content,
      audiences,
      targetAudience: audiences.map((a) => NAMES[a]).join(", "),
      recipientCount: people.size,
      channel: "Email Newsletter",
      status: "Queued",
      createdBy: req.adminUser?.id,
    });
    await BroadcastRecipient.insertMany([...people].map(([email, name]) => ({ campaign: campaign._id, email, name })), { ordered: false });
    await logAudit({
      req,
      actor: getActor(req),
      action: "comms.broadcast:create",
      resourceType: "broadcast_campaign",
      resourceId: campaign.id,
      outcome: "success",
      after: campaign.toObject(),
    });
    res.status(201).json({ success: true, data: campaign });
  } catch (error) {
    console.error("createBroadcast error:", error);
    res.status(500).json({ success: false, message: "Failed to save the broadcast." });
  }
}

/** Sends the next part and answers with how far it is; the CMS calls again until nobody is left. */
export async function sendBroadcast(req: RbacRequest, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const campaign = /^[a-f0-9]{24}$/i.test(id) ? await BroadcastCampaign.findById(id) : null;
    if (!campaign || !campaign.audiences?.length) {
      res.status(404).json({ success: false, message: "This broadcast cannot be sent." });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({ success: false, message: NO_MAILBOX });
      return;
    }
    if (req.body?.retryFailed) {
      await BroadcastRecipient.updateMany({ campaign: campaign._id, status: "failed" }, { $set: { status: "pending" } });
      await progress(campaign._id as any);
    }
    const data = await sendNextPart(campaign, apiBase(req));
    if (data?.finishedAt && data.status !== "Sending") {
      await logAudit({ req, actor: getActor(req), action: "comms.broadcast:send", resourceType: "broadcast_campaign", resourceId: id, outcome: "success", after: { sent: data.sentCount, failed: data.failedCount } });
    }
    res.json({ success: true, data });
  } catch (error) {
    console.error("sendBroadcast error:", error);
    res.status(500).json({ success: false, message: "Sending stopped. Press Continue sending; nobody gets the email twice." });
  }
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head>
<body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#071527"><main style="max-width:440px;margin:12vh auto;padding:32px 24px;background:#fff;border-radius:16px;text-align:center">
<p style="font-weight:800;color:#c2410c;margin:0 0 12px">ISLAH Welfare Foundation</p><h1 style="font-size:20px;margin:0 0 12px">${title}</h1>${body}</main></body></html>`;

/** Opened from the link in a broadcast. Asks first: mail programs open links by themselves to check them. */
export async function unsubscribePage(req: Request, res: Response): Promise<void> {
  const email = await unsubscribeEmailOf(req.query.r, req.query.t).catch(() => null);
  res.setHeader("Cache-Control", "no-store");
  if (!email) {
    res.status(404).send(page("This link does not work", "<p>Please reply to the email and we will take you off the list.</p>"));
    return;
  }
  if (req.method === "POST") {
    await EmailOptOut.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true });
    res.send(page("You are unsubscribed", "<p>You will not get newsletters and appeals from us any more. Receipts, cards and codes will still reach you.</p>"));
    return;
  }
  res.send(
    page(
      "Stop newsletters and appeals?",
      `<p>Receipts, cards and codes will still reach you.</p><form method="post"><button style="margin-top:8px;padding:12px 24px;border:0;border-radius:10px;background:#071527;color:#fff;font-weight:700;font-size:15px;cursor:pointer">Unsubscribe</button></form>`
    )
  );
}
