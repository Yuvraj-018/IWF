/**
 * One-off: save the organisation profile (legal details from client/legal.txt) and the website's
 * downloadable documents in the database, so both are edited in the CMS (Site-wide › Organisation &
 * Documents). Values are the ones the website shows today. Skips a setting that is already saved.
 *
 *   npx tsx src/scripts/seedOrgProfile.ts           # dry run
 *   npx tsx src/scripts/seedOrgProfile.ts --apply
 */
import "dotenv/config";
import mongoose from "mongoose";
import { SiteSetting } from "../models/SiteSetting.js";
import { ORG_DEFAULTS } from "../services/orgProfile.js";

const apply = process.argv.includes("--apply");
const R2 = "https://pub-9df833ce82f4452db02dda1a3edca3d4.r2.dev/docs";

// phone/email live in contact_info; the administrative office address in contact_offices.
const { phone: _phone, email: _email, adminOffice: _admin, ...profile } = ORG_DEFAULTS;

const DOCUMENTS: Record<string, { title: string; url: string }> = {
  "annual-report-latest": { title: "Latest annual report", url: `${R2}/islah_annual_report_latest.pdf` },
  "foundation-brochure": { title: "Foundation brochure / profile", url: `${R2}/islah_foundation_brochure.pdf` },
  "focus-areas": { title: "Focus areas — what we do", url: `${R2}/list_of_focus_areas_what_we_do.pdf` },
  "volunteer-handbook": { title: "Get involved & volunteer handbook", url: `${R2}/get_involved_and_volunteer_handbook.pdf` },
  "banking-details": { title: "Official banking & contact details", url: `${R2}/official_banking_and_contact_details.pdf` },
  "fundraising-guide": { title: "Fundraising for community relief", url: `${R2}/fundraising_for_community_relief.pdf` },
  "programme-education": { title: "Programme brochure — Education", url: `${R2}/programs/education_and_learning_centres.pdf` },
  "programme-healthcare": { title: "Programme brochure — Healthcare", url: `${R2}/programs/healthcare_and_emergency_relief.pdf` },
  "programme-skills": { title: "Programme brochure — Skills & livelihoods", url: `${R2}/programs/skills_livelihood_and_vocational_training.pdf` },
  "programme-women": { title: "Programme brochure — Women & youth", url: `${R2}/programs/women_and_youth_empowerment.pdf` },
  "programme-agriculture": { title: "Programme brochure — Agriculture", url: `${R2}/programs/agriculture_and_sustainable_livelihoods.pdf` },
};

async function seed(key: string, data: Record<string, unknown>, describe: string[]) {
  const existing = (await SiteSetting.findOne({ key }).lean()) as any;
  if (existing?.data && Object.keys(existing.data).length) {
    // Only add fields that have never been saved; nothing already there is changed.
    const missing = Object.fromEntries(Object.entries(data).filter(([k]) => !(k in existing.data)));
    if (!Object.keys(missing).length) {
      console.log(`${key}: already saved, nothing missing.`);
      return;
    }
    console.log(`${key}: would add missing fields\n` + Object.entries(missing).map(([k, v]) => `  - ${k}: ${typeof v === "object" ? "…" : v}`).join("\n"));
    if (apply) {
      const set = Object.fromEntries(Object.entries(missing).map(([k, v]) => [`data.${k}`, v]));
      await SiteSetting.updateOne({ key }, { $set: set });
    }
    return;
  }
  console.log(`${key}: would save\n` + describe.map((l) => `  - ${l}`).join("\n"));
  if (apply) {
    await SiteSetting.updateOne({ key }, { $set: { key, category: "general", data } }, { upsert: true });
  }
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  await seed(
    "org_profile",
    profile,
    Object.entries(profile)
      .filter(([k]) => k !== "certificates")
      .map(([k, v]) => `${k}: ${v}`)
  );
  await seed(
    "site_documents",
    DOCUMENTS,
    Object.entries(DOCUMENTS).map(([k, d]) => `${k}: ${d.url.replace(R2, "…")}`)
  );
  console.log(apply ? "Applied." : "Dry run; pass --apply to write.");
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
