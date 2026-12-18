import { Home, ChevronRight } from "lucide-react";
import { MembershipStatusPortal } from "@/components/membership/MembershipStatusPortal";

/** Login and account for members and donors: card, renewal, donations and receipts, own details. */
export default function MemberAccountPage() {
  return (
    <main className="bg-slate-50 min-h-screen">
      {/* Slim title bar so the sign-in form / account is visible without scrolling */}
      <div className="bg-[#0b1f3b] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-white/70">
            <a href="/" className="flex items-center gap-1 hover:text-white">
              <Home className="w-3.5 h-3.5" /> Home
            </a>
            <ChevronRight className="w-3 h-3" />
            <span className="text-brand-orange font-semibold">My Account</span>
          </nav>
          <h1 className="text-xl sm:text-2xl font-bold mt-1.5">My Account</h1>
        </div>
      </div>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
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
