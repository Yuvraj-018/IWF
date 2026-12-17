import { StandardPageHero } from "@/components/layout/StandardPageHero";
import { MembershipStatusPortal } from "@/components/membership/MembershipStatusPortal";

/** Member login and account: card, renewal, donations and receipts, involvement, own details and password. */
export default function MemberAccountPage() {
  return (
    <main className="bg-slate-50 min-h-screen">
      <StandardPageHero
        badge="MEMBER LOGIN"
        title="My Account"
        description="Sign in with your membership ID and password, or with a one-time code sent to your registered mobile. See your membership card, renew, donate, download receipts and view your history."
        breadcrumb={[{ label: "My Account" }]}
      />
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <MembershipStatusPortal />
        <p className="text-center text-xs text-slate-500 mt-6">
          Not a member yet?{" "}
          <a href="/membership" className="font-semibold text-brand-orange hover:underline">
            Become a member
          </a>
        </p>
      </section>
    </main>
  );
}
