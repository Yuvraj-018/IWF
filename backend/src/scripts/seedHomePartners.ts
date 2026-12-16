/**
 * One-off: save the Home page "Our Partners" list in the CMS (setting "home_partners") so it is
 * edited at Website Pages › Home. Logos are files bundled with the website (client/public/partners).
 * Skips if partners are already saved.
 *
 *   npx tsx src/scripts/seedHomePartners.ts           # dry run
 *   npx tsx src/scripts/seedHomePartners.ts --apply
 */
import "dotenv/config";
import mongoose from "mongoose";
import { SiteSetting } from "../models/SiteSetting.js";

const apply = process.argv.includes("--apply");

const PARTNERS = [
  { name: "Tata Consultancy Services", short: "TCS", type: "Technology & Skill Partner", logo: "tcs" },
  { name: "HCL Foundation", short: "HCL", type: "CSR & Rural Empowerment", logo: "hcl" },
  { name: "Infosys Foundation", short: "Infosys", type: "Education & Health Support", logo: "infosys" },
  { name: "Wipro Cares", short: "Wipro", type: "Community Sustainability", logo: "wipro" },
  { name: "Tech Mahindra Foundation", short: "Tech M", type: "Vocational & Disability", logo: "techm" },
  { name: "Reliance Foundation", short: "Reliance", type: "Healthcare & Nutrition", logo: "" },
  { name: "SBI Foundation", short: "SBI", type: "Financial Inclusion & Aid", logo: "sbi" },
  { name: "Azim Premji Foundation", short: "APF", type: "Primary Education Initiative", logo: "" },
  { name: "L&T Public Charitable Trust", short: "L&T", type: "Infrastructure & Water", logo: "" },
  { name: "Adani Foundation", short: "Adani", type: "Community Transformation", logo: "adani" },
].map((p, i) => ({
  id: `p${i + 1}`,
  name: p.name,
  short: p.short,
  type: p.type,
  website: "",
  logoUrl: p.logo ? `/partners/${p.logo}.svg` : "",
}));

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const existing = (await SiteSetting.findOne({ key: "home_partners" }).lean()) as any;
  if (existing?.data?.partners?.length) {
    console.log(`home_partners: ${existing.data.partners.length} already saved, leaving them.`);
  } else {
    PARTNERS.forEach((p) => console.log(`  - ${p.name}${p.logoUrl ? ` (${p.logoUrl})` : " (no logo yet)"}`));
    if (apply) {
      await SiteSetting.updateOne(
        { key: "home_partners" },
        { $set: { key: "home_partners", category: "general", data: { partners: PARTNERS } } },
        { upsert: true }
      );
    }
    console.log(apply ? "Applied." : "Dry run; pass --apply to write.");
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
