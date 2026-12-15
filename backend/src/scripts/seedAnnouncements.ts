/**
 * One-off: save the website's top announcement bar messages in the database, so the CMS shows and
 * edits exactly what the site displays. Before this, the site fell back to a list built into its code
 * whenever nothing was saved, including two invented dated events, which are left out here.
 *
 * Does nothing if announcements were already saved in the CMS.
 *
 *   npx tsx src/scripts/seedAnnouncements.ts           # dry run
 *   npx tsx src/scripts/seedAnnouncements.ts --apply
 */
import "dotenv/config";
import mongoose from "mongoose";
import { SiteSetting } from "../models/SiteSetting.js";

const apply = process.argv.includes("--apply");

const ITEMS = [
  { text: "Notification for change in Registration", link: "/about/legal-status" },
  { text: "ISLAH — Integrated Social, Livelihood, Advancement & Humanitarian Action", link: "/" },
  { text: "Registered Office: Bathiya, Darbhanga, Bihar – 847423", link: "/about/legal-status" },
  { text: "Delhi Administrative Office: B-144, Abul Fazal Enclave-II, Okhla, New Delhi - 110025, India", link: "/contact" },
  { text: "Join our mission — volunteer, donate or partner with us", link: "/volunteer" },
].map((item, i, all) => ({ ...item, startsAt: "", endsAt: "", active: true, priority: all.length - i }));

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const existing = await SiteSetting.findOne({ key: "announcements" }).lean();
  const saved = ((existing as any)?.data?.items || []).filter((a: any) => a?.text?.trim());
  if (saved.length) {
    console.log(`Announcements already saved (${saved.length}). Nothing to do.`);
  } else {
    console.log("Would save:\n" + ITEMS.map((i) => `  - ${i.text}  →  ${i.link}`).join("\n"));
    if (apply) {
      await SiteSetting.updateOne(
        { key: "announcements" },
        { $set: { key: "announcements", category: "general", data: { items: ITEMS } } },
        { upsert: true }
      );
      console.log("Applied.");
    } else {
      console.log("Dry run; pass --apply to write.");
    }
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
