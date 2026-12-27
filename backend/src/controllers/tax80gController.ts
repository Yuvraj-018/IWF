import { Response } from "express";
import { isValidObjectId } from "mongoose";
import { Donation } from "../models/Donation.js";
import { getActor, type RbacRequest } from "../middlewares/rbac.js";
import { logAudit } from "../services/auditService.js";
import { RECEIVED_DONATION } from "../services/reportService.js";
import { isValidPan } from "../utils/pan.js";
import { istDay, istDayRange } from "../utils/dateUtils.js";

const cleanPan = (pan: unknown) => String(pan ?? "").trim().toUpperCase();
/** For the activity log, which is read by more people than donor details are. */
const hidden = (pan: string) => (pan ? `${pan.slice(0, 2)}******${pan.slice(-2)}` : "none");

/**
 * Marks the 80G certificate (Form 10BE) of the chosen donations as issued, or as pending again.
 * Body: { ids, issued, number?, issuedOn? "YYYY-MM-DD" }
 */
export async function set80GCertificate(req: RbacRequest, res: Response): Promise<void> {
  try {
    const { ids, issued, number, issuedOn } = req.body || {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((id) => typeof id === "string" && isValidObjectId(id))) {
      res.status(400).json({ success: false, message: "Select between 1 and 500 donations." });
      return;
    }
    if (typeof issued !== "boolean") {
      res.status(400).json({ success: false, message: "Choose Issued or Pending." });
      return;
    }
    const actor = getActor(req);
    const donations = await Donation.find({ _id: { $in: ids }, taxExemption: true, ...RECEIVED_DONATION }).select("receiptNo pan").lean();

    if (!issued) {
      await Donation.updateMany({ _id: { $in: donations.map((d) => d._id) } }, { $unset: { certificate80G: 1 } });
      await logAudit({
        req, action: "finance.80g_certificate.pending", resourceType: "donation", severity: "warning",
        after: { receipts: donations.map((d) => d.receiptNo) },
      });
      res.json({ success: true, updated: donations.length, skipped: ids.length - donations.length, message: `${donations.length} marked as pending.` });
      return;
    }

    const certificateNumber = String(number ?? "").trim().slice(0, 60);
    const day = issuedOn ? istDayRange(issuedOn, undefined).from : new Date();
    if (!day || istDay(day) > istDay(new Date())) {
      res.status(400).json({ success: false, message: "Choose the date the certificate was issued. It cannot be in the future." });
      return;
    }
    const ready = donations.filter((d) => isValidPan(d.pan));
    if (!ready.length) {
      res.status(400).json({ success: false, message: "A certificate needs a valid PAN. Correct the PAN first, then mark it as issued." });
      return;
    }
    if (certificateNumber && new Set(ready.map((d) => cleanPan(d.pan))).size > 1) {
      res.status(400).json({ success: false, message: "A certificate number belongs to one donor. Select one donor's donations, or leave the number empty." });
      return;
    }
    await Donation.updateMany(
      { _id: { $in: ready.map((d) => d._id) } },
      { $set: { certificate80G: { ...(certificateNumber ? { number: certificateNumber } : {}), issuedOn: day, by: actor.name, at: new Date() } } }
    );
    await logAudit({
      req, action: "finance.80g_certificate.issued", resourceType: "donation",
      after: { receipts: ready.map((d) => d.receiptNo), number: certificateNumber || null, issuedOn: istDay(day) },
    });
    const skipped = ids.length - ready.length;
    res.json({
      success: true, updated: ready.length, skipped,
      message: `${ready.length} marked as issued.${skipped ? ` ${skipped} left pending: no valid PAN.` : ""}`,
    });
  } catch (error) {
    console.error("set80GCertificate error:", error);
    res.status(500).json({ success: false, message: "Could not save the certificate status" });
  }
}

/**
 * Corrects or adds a donor's PAN on one donation. Adding it to a donation without 80G puts it in the register.
 * If the PAN changes after a certificate was issued, that certificate shows the old PAN, so it is pending again.
 */
export async function correct80GPan(req: RbacRequest, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    const pan = cleanPan(req.body?.pan);
    if (!isValidPan(pan)) {
      res.status(400).json({ success: false, message: "This PAN is not valid. It should look like ABCPV1234F." });
      return;
    }
    const donation = isValidObjectId(id) ? await Donation.findOne({ _id: id, ...RECEIVED_DONATION }).select("receiptNo pan taxExemption certificate80G").lean() : null;
    if (!donation) {
      res.status(404).json({ success: false, message: "Donation not found, or its payment was not received." });
      return;
    }
    const before = cleanPan(donation.pan);
    const reissue = Boolean(donation.certificate80G?.issuedOn) && before !== pan;
    await Donation.updateOne({ _id: id }, { $set: { pan, taxExemption: true }, ...(reissue ? { $unset: { certificate80G: 1 } } : {}) });
    await logAudit({
      req, action: "finance.80g_pan.corrected", resourceType: "donation", resourceId: donation.receiptNo, severity: "warning",
      before: { pan: hidden(before) }, after: { pan: hidden(pan), certificate: reissue ? "Pending again" : undefined },
    });
    res.json({
      success: true,
      message: reissue ? "PAN corrected. The certificate is pending again, because the issued one has the old PAN." : "PAN saved.",
    });
  } catch (error) {
    console.error("correct80GPan error:", error);
    res.status(500).json({ success: false, message: "Could not save the PAN" });
  }
}
