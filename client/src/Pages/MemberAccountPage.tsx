import { Home, ChevronRight } from "lucide-react";
import { usePageHeading } from "@/hooks/usePageHeading";
import { MembershipStatusPortal } from "@/components/membership/MembershipStatusPortal";

/** Login and account for members and donors: card, renewal, donations and receipts, own details. */
export default function MemberAccountPage() {
  const heading = usePageHeading({
    title: "My Account",
    description: "Your membership, donations, receipts and certificates in one place.",
  });
  return (
    <main className="bg-slate-50 min-h-screen">
      {/* Slim title bar so the sign-in form / account is visible without scrolling */}
      <div className="bg-[#0b1f3b] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-white/70">
            <a href="/" className="flex items-center gap-1 hover:text-white">
              <Home className="w-3.5 h-3.5" /> Home
            </a>
            <ChevronRight className="w-3 h-3" />
            <span className="text-brand-orange font-semibold">My Account</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-bold mt-2">{heading.title}</h1>
          <p className="text-sm text-white/70 mt-1.5">{heading.description}</p>
        </div>
      </div>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <MembershipStatusPortal />
        <p className="text-center text-sm text-slate-500 mt-6">
          Not a member yet?{" "}
          <a href="/membership#membership-form" className="font-semibold text-brand-orange hover:underline">
            Become a member
          </a>
        </p>
      </section>
    </main>
  );
}
