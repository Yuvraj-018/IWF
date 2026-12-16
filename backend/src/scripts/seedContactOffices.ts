/**
 * One-off: move the Contact page's offices and key contact people into the database (setting
 * "contact_offices") so they are edited in the CMS (Website Pages → Contact). The values are the ones
 * the page showed from its code, so the website looks the same afterwards.
 *
 * Also corrects "contact_info" (CMS → Settings → Organisation): it held placeholder phone numbers and a
 * wrong Darbhanga address that the website never used. It now keeps only the main phone and email the
 * site shows.
 *
 *   npx tsx src/scripts/seedContactOffices.ts           # dry run
 *   npx tsx src/scripts/seedContactOffices.ts --apply
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import mongoose from "mongoose";
import { SiteSetting } from "../models/SiteSetting.js";

const apply = process.argv.includes("--apply");
const seed = JSON.parse(readFileSync(new URL("./contactOfficesSeedData.json", import.meta.url), "utf8"));
const CONTACT_INFO = { primaryPhone: "+91 9811861633", primaryEmail: "info@iwfindia.org" };

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);

  const offices = (await SiteSetting.findOne({ key: "contact_offices" }).lean()) as any;
  if (offices?.data?.offices?.length) {
    console.log(`contact_offices already saved (${offices.data.offices.length} offices). Leaving it.`);
  } else {
    console.log(`contact_offices: would save ${seed.offices.length} offices and ${seed.persons.length} contact persons:`);
    for (const o of seed.offices) console.log(`  - ${o.badge}: ${o.city} — ${o.inCharge}`);
    for (const p of seed.persons) console.log(`  - ${p.title}: ${p.name}`);
    if (apply) {
      await SiteSetting.updateOne(
        { key: "contact_offices" },
        { $set: { key: "contact_offices", category: "contact", data: seed } },
        { upsert: true }
      );
    }
  }

  const info = (await SiteSetting.findOne({ key: "contact_info" }).lean()) as any;
  console.log("contact_info now:", JSON.stringify(info?.data || null));
  console.log("contact_info would become:", JSON.stringify(CONTACT_INFO));
  if (apply) {
    await SiteSetting.updateOne(
      { key: "contact_info" },
      { $set: { key: "contact_info", category: "contact", data: CONTACT_INFO } },
      { upsert: true }
    );
  }

  console.log(apply ? "Applied." : "Dry run; pass --apply to write.");
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
