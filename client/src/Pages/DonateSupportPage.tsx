import { formHashOf } from "@/components/forms/RoleFormModal";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  GraduationCap,
  Handshake,
  Heart,
  HeartHandshake,
  Landmark,
  LifeBuoy,
  MapPin,
  RefreshCcw,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Footer, Header, NotificationTicker, UtilityBar } from "@/components/layout/SiteLayout";
import SubpageHeroCarousel from "@/components/common/SubpageHeroCarousel";
import {
  HERO_PRIMARY_BTN,
  HERO_SECONDARY_BTN,
  IconCards,
  JourneySteps,
  PolicyLinks,
  Section,
  SectionHeader,
  pastel,
} from "@/components/getInvolved/PageSections";
import { DONOR_TIERS, tierRangeText, type DonorTier } from "@/components/documents/donorTier";
import { DONATION_FAQS, GENERAL_SUPPORT, SUPPORT_AREA_INFO } from "@/content/donationContent";
import { useSiteSettings } from "@/hooks/useSiteSettings";

/**
 * Donation & Support: explains where support goes and sends donors to the single
 * donation form at /donate (optionally prefilled for an area or amount).
 */

const TIER_LOOK: Record<DonorTier, { icon: LucideIcon; cls: string }> = {
  General: { icon: Heart, cls: "bg-emerald-50 text-emerald-700" },
  Silver: { icon: Star, cls: "bg-slate-100 text-slate-600" },
  Gold: { icon: Award, cls: "bg-amber-50 text-amber-700" },
  Platinum: { icon: Sparkles, cls: "bg-sky-50 text-slate-800" },
};

const MORE_THAN_DONATION: { icon: LucideIcon; title: string; cta: string; to: string }[] = [
  { icon: HeartHandshake, title: "Volunteer", cta: "Volunteer With Us", to: "/volunteer" },
  { icon: Handshake, title: "Partner", cta: "Explore Partnership", to: "/partner" },
  { icon: GraduationCap, title: "Mentor", cta: "Become a Mentor", to: "/mentor" },
  { icon: Target, title: "Sponsor", cta: "Sponsor a Programme", to: "/sponsor" },
  { icon: UserPlus, title: "Member", cta: "Become a Member", to: "/membership" },
];

/** Solid orange donate button used throughout the page body. */
const donateBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-orange hover:bg-orange-600 text-white font-semibold shadow-sm shadow-orange-600/25 transition-all active:scale-95";
const outlineBtn =
  "inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-sm font-semibold transition";

export default function DonateSupportPage() {
  const navigate = useNavigate();
  const { settings } = useSiteSettings();
  const [brochureBusy, setBrochureBusy] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // The donation form used to live on this page; old links to it now go to /donate.
  useEffect(() => {
    if (window.location.hash === "#donation-form") navigate({ to: "/donate", hash: "donation-form", replace: true });
  }, [navigate]);

  const downloadBrochure = async () => {
    // A brochure uploaded in the CMS replaces the one made here from the options on this page.
    const uploaded = settings.site_documents?.["support-options-brochure"]?.url;
    if (uploaded) {
      window.open(uploaded, "_blank", "noopener");
      return;
    }
    setBrochureBusy(true);
    try {
      const { downloadSupportOptionsBrochure } =
        await import("@/components/donation/supportOptionsBrochure");
      await downloadSupportOptionsBrochure();
    } catch {
      toast.error("Could not prepare the brochure. Please try again.");
    } finally {
      setBrochureBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col font-sans">
      <NotificationTicker />
      <UtilityBar />
      <Header />

      <main className="flex-grow">
        {/* Hero */}
        <SubpageHeroCarousel
          tag="DONATION & SUPPORT"
          title="Give With Purpose. Support Meaningful Change."
          subtitle="Your contribution helps ISLAH create opportunities for people and communities across rural and underserved areas."
          breadcrumbs={[
            { label: "Get Involved", href: "/get-involved" },
            { label: "Donation & Support" },
          ]}
        >
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link to="/donate" hash="donation-form" className={HERO_PRIMARY_BTN}>
              Donate Now <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={downloadBrochure}
              disabled={brochureBusy}
              className={HERO_SECONDARY_BTN}
            >
              <FileText className="w-4 h-4" />
              {brochureBusy ? "Preparing PDF…" : "Support Options Brochure (PDF)"}
            </button>
          </div>
        </SubpageHeroCarousel>

        {/* 01. Why your support matters */}
        <Section>
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <SectionHeader
                eyebrow="01. Why Your Support Matters"
                title="Together, We Can Help Create Possibilities."
              />
              <p className="-mt-3 text-sm text-slate-600 leading-relaxed">
                In many rural and underserved communities, access to education, healthcare, skills
                and livelihoods remains limited. ISLAH addresses these needs through community-led
                programmes, and your support provides the resources to run and sustain them.
              </p>
              <div className="flex flex-wrap gap-3 mt-5">
                <Link to="/donate" hash="donation-form" className={`${donateBtn} px-5 py-2.5 text-sm`}>
                  Donate Now <ArrowRight className="w-4 h-4" />
                </Link>
                <Link to="/programs" className={outlineBtn}>
                  Explore Our Programmes <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
            <div className="lg:col-span-7">
              <IconCards
                columns={2}
                items={[
                  {
                    icon: TrendingUp,
                    title: "Expand Opportunities",
                    desc: "Access to learning, skills, health and community development.",
                  },
                  {
                    icon: MapPin,
                    title: "Reach Underserved Communities",
                    desc: "Extend programmes to places where resources are limited.",
                  },
                  {
                    icon: Users,
                    title: "Strengthen Local Capacity",
                    desc: "Training, knowledge-sharing and community participation.",
                  },
                  {
                    icon: RefreshCcw,
                    title: "Sustain Programmes",
                    desc: "Keep ongoing initiatives running responsibly.",
                  },
                  {
                    icon: LifeBuoy,
                    title: "Respond to Humanitarian Needs",
                    desc: "Relief, rehabilitation and emergency medical support.",
                  },
                ]}
              />
            </div>
          </div>
        </Section>

        {/* 02. Where your support can make a difference */}
        <Section tone="muted" id="support-areas">
          <SectionHeader
            eyebrow="02. Where Your Support Can Make a Difference"
            title="Eight Interconnected Areas. One Shared Purpose."
            desc="Choose an area to donate to, or give general support and let ISLAH allocate it where the need is greatest."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SUPPORT_AREA_INFO.map((a, i) => {
              const p = pastel(i);
              return (
                <div
                  key={a.name}
                  className={`rounded-xl border border-slate-200 bg-white p-5 transition ${p.hover} flex flex-col`}
                >
                  <span
                    className={`self-start text-[11px] font-semibold px-2 py-0.5 rounded-full ${p.bg} ${p.icon}`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="text-sm sm:text-base font-semibold text-[#071527] mt-2.5 leading-snug">
                    {a.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed flex-1">
                    {a.desc}
                  </p>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Link
                      to={a.to}
                      className="text-xs font-semibold text-slate-600 hover:text-[#071527]"
                    >
                      Learn more →
                    </Link>
                    <Link
                      to="/donate" hash="donation-form"
                      search={{ financialType: a.name } as never}
                      className={`${donateBtn} px-3.5 py-1.5 text-xs`}
                    >
                      <Heart className="w-3.5 h-3.5 fill-white" /> Donate
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50/50 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <span className="w-10 h-10 rounded-lg bg-white border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm sm:text-base font-semibold text-[#071527]">
                {GENERAL_SUPPORT}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                Not sure where to give? ISLAH will allocate your contribution to current priorities.
              </p>
            </div>
            <Link
              to="/donate" hash="donation-form"
              search={{ financialType: "General Donation" } as never}
              className={`${donateBtn} px-5 py-2.5 text-sm shrink-0`}
            >
              Give General Support <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </Section>

        {/* 03. Donor recognition */}
        <Section>
          <SectionHeader
            eyebrow="03. Donor Recognition"
            title="ISLAH Donor Recognition Levels"
            desc="Based on a single contribution. Every donor receives an acknowledgement; public recognition is always your choice."
          />
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden max-w-4xl">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 sm:px-5 py-3">Level</th>
                  <th className="px-4 sm:px-5 py-3">Contribution</th>
                  <th className="px-4 sm:px-5 py-3 text-right">
                    <span className="sr-only">Donate</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...DONOR_TIERS].reverse().map((t) => {
                  const look = TIER_LOOK[t.tier];
                  const Icon = look.icon;
                  return (
                    <tr key={t.tier} className="hover:bg-slate-50/60 transition">
                      <td className="px-4 sm:px-5 py-3">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${look.cls}`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="text-sm font-semibold text-[#071527]">{t.label}</span>
                        </span>
                      </td>
                      <td className="px-4 sm:px-5 py-3 text-xs sm:text-sm text-slate-700">
                        {tierRangeText(t)}
                      </td>
                      <td className="px-4 sm:px-5 py-3 text-right">
                        <Link
                          to="/donate" hash="donation-form"
                          search={(t.min ? { amount: String(t.min) } : {}) as never}
                          className={`${donateBtn} px-3.5 py-1.5 text-xs whitespace-nowrap`}
                        >
                          Donate <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        {/* 04. How it works */}
        <Section tone="muted">
          <SectionHeader eyebrow="04. How It Works" title="Simple. Secure. Documented." />
          <JourneySteps
            steps={[
              { title: "Choose", desc: "Pick an area, a programme or a patient — or leave it to us." },
              { title: "Contribute", desc: "Pay securely online through Razorpay." },
              { title: "Receive", desc: "Get your receipt and acknowledgement by email instantly." },
              { title: "Stay Connected", desc: "Hear how your support is used, if you opt in." },
            ]}
          />
        </Section>

        {/* 05. Responsible stewardship */}
        <Section>
          <SectionHeader
            eyebrow="05. Our Responsibility"
            title="Your Contribution Deserves Responsible Stewardship."
          />
          <IconCards
            columns={3}
            items={[
              {
                icon: Target,
                title: "Purpose",
                desc: "Funds are tied to identified community and programme needs.",
              },
              {
                icon: Landmark,
                title: "Financial Administration",
                desc: "Contributions are recorded and handled through set processes.",
              },
              {
                icon: Eye,
                title: "Monitoring",
                desc: "Programmes are reviewed as they are implemented.",
              },
              {
                icon: BookOpenCheck,
                title: "Transparency & Reporting",
                desc: "Relevant updates and reports are shared with supporters.",
              },
            ]}
          />
          <div className="mt-6">
            <PolicyLinks
              links={[
                { label: "Donation Policy", to: "/donation-policy" },
                { label: "Financial Transparency", to: "/financial-transparency-policy" },
                { label: "Refund Policy", to: "/refund-policy" },
                { label: "Privacy Policy", to: "/privacy-policy" },
              ]}
            />
          </div>
        </Section>

        {/* 06. More than donation */}
        <Section tone="muted">
          <SectionHeader
            eyebrow="06. More Than Donation"
            title="There Are Many Ways to Stand with ISLAH."
          />
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {MORE_THAN_DONATION.map((m, i) => {
              const p = pastel(i);
              const Icon = m.icon;
              return (
                <Link
                  key={m.to}
                  to={m.to}
                  hash={formHashOf(m.to)}
                  className={`group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 ${p.hover} flex flex-col`}
                >
                  <span
                    className={`w-9 h-9 rounded-lg ${p.bg} ${p.icon} flex items-center justify-center`}
                  >
                    <Icon className="w-4.5 h-4.5" />
                  </span>
                  <h3 className="text-sm font-semibold text-[#071527] mt-2.5">{m.title}</h3>
                  <span className="mt-1 text-xs font-semibold text-brand-orange group-hover:text-orange-700">
                    {m.cta} →
                  </span>
                </Link>
              );
            })}
          </div>
        </Section>

        {/* 07. FAQ */}
        <section className="py-12 sm:py-14 bg-white border-b border-slate-100">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-xl mx-auto mb-8">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-orange">
                07. Questions & Answers
              </span>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#071527] mt-1">
                Frequently Asked Questions
              </h2>
            </div>
            <div className="space-y-2.5">
              {DONATION_FAQS.map((faq, index) => {
                const isOpen = openFaq === index;
                return (
                  <div
                    key={faq.q}
                    className="border border-slate-200 rounded-xl overflow-hidden transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : index)}
                      aria-expanded={isOpen}
                      className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 bg-slate-50/50 hover:bg-slate-50 transition"
                    >
                      <span className="font-semibold text-xs sm:text-sm text-[#071527]">
                        {faq.q}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-brand-orange shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-5 py-3.5 text-xs sm:text-sm text-slate-600 bg-white border-t border-slate-100 leading-relaxed">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-12 sm:py-14 bg-slate-50 text-center">
          <div className="max-w-2xl mx-auto px-4">
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#071527]">
              Every Contribution Becomes Part of a Larger Effort.
            </h2>
            <div className="flex flex-wrap justify-center gap-3 mt-5">
              <Link to="/donate" hash="donation-form" className={`${donateBtn} px-6 py-3 text-sm`}>
                Donate Now <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/contact" className={outlineBtn}>
                Contact ISLAH <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
