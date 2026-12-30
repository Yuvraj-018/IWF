import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { EARLY_LANGUAGE_SCRIPT } from "@/lib/i18n/languages";
import {
  Home,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import PageTransition, { ScrollProgressBar } from "@/components/PageTransition";

import { Toaster } from "@/components/ui/sonner";
import { QuickMessageWidget } from "@/components/layout/QuickMessageWidget";
import { DEFAULT_SOCIAL_LINKS } from "@/hooks/useSiteSettings";
import { SocialStrip } from "@/components/layout/SocialStrip";
import { Header, Footer, NotificationTicker, UtilityBar } from "@/components/layout/SiteLayout";
import { startPageContent } from "@/lib/pageContent/pageContent";
import { SITE_URL } from "@/lib/siteUrl";
import { CONTACT_DETAILS } from "@/content/siteContent";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  useEffect(() => {
    const prev = document.title;
    document.title = "404 — Page Not Found | ISLAH Welfare Foundation";
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) metaRobots.setAttribute("content", "noindex, follow");
    return () => { document.title = prev; };
  }, []);

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col font-sans">
      <NotificationTicker />
      <UtilityBar />
      <Header />
      <main className="flex-grow flex items-center justify-center px-4 py-20">
        <div className="max-w-lg w-full text-center">
          {/* Large 404 */}
          <div className="relative inline-block mb-6">
            <span className="text-[120px] sm:text-[160px] font-black text-slate-300 leading-none select-none">
              404
            </span>
            <div className="absolute inset-0 flex items-center justify-center">
              <AlertTriangle className="w-14 h-14 text-brand-orange opacity-80" />
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold text-[#071527] mb-3">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed mb-8 max-w-sm mx-auto">
            The page you're looking for doesn't exist or may have been moved.
            Let's get you back on track.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand-orange hover:bg-orange-600 text-white font-semibold text-sm transition-all shadow-sm active:scale-95"
            >
              <Home className="w-4 h-4" />
              Go to Homepage
            </Link>
            <Link
              to="/donate" hash="donation-form"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-all active:scale-95"
            >
              Donate
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-all active:scale-95"
            >
              Contact Us
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <p className="mt-10 text-xs text-slate-400">
            Error 404 — ISLAH Welfare Foundation
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  console.error("Root router error:", error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ matches }) => {
    // This page's own address. None on the 404 page (only this root matches there) and on the empty page
    // that the browser fills in for patient pages.
    const path = matches[matches.length - 1].pathname.replace(/(.)\/+$/, "$1");
    const pageUrl = matches.length < 2 || path === "/patients/app-shell" ? undefined : `${SITE_URL}${path}`;
    return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Islah Welfare Foundation — Empowering Lives Through Education, Healthcare & Livelihood" },
      { name: "description", content: "Islah Welfare Foundation is a registered non-profit organization in India dedicated to healthcare, quality education, women empowerment, sustainable agriculture, and community welfare with 80G tax exemption." },
      { name: "keywords", content: "Islah Welfare Foundation, NGO India, 80G Tax Exemption, Healthcare Charity, Education NGO Bihar, Women Empowerment, Rural Development, Donation, Social Justice, Relief" },
      { name: "author", content: "Islah Welfare Foundation" },
      { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
      { property: "og:locale", content: "en_IN" },
      { property: "og:site_name", content: "Islah Welfare Foundation" },
      { property: "og:title", content: "Islah Welfare Foundation — Empowering Communities" },
      { property: "og:description", content: "Empowering Lives Through Education, Healthcare, Livelihood & Emergency Relief with 80G Tax Exemption." },
      { property: "og:type", content: "website" },
      ...(pageUrl ? [{ property: "og:url", content: pageUrl }] : []),
      { property: "og:image", content: `${SITE_URL}/og-cover.jpg` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Islah Welfare Foundation — Empowering Communities" },
      { name: "twitter:description", content: "Dedicated to education, critical healthcare, livelihood, and community relief with 80G tax benefits." },
      { name: "twitter:image", content: `${SITE_URL}/og-cover.jpg` },
    ],
    links: [
      ...(pageUrl ? [{ rel: "canonical", href: pageUrl }] : []),
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,400;1,600&family=Open+Sans:ital,wght@0,300..800;1,300..800&display=swap" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "NGO",
          "name": "Islah Welfare Foundation",
          "alternateName": "ISLAH",
          "url": SITE_URL,
          "logo": `${SITE_URL}/logo.png`,
          "description": "Registered non-profit organization in India working in healthcare, education, livelihood, emergency relief, and community welfare with 80G tax exemption.",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": "Darbhanga",
            "addressRegion": "Bihar",
            "postalCode": "847423",
            "addressCountry": "IN"
          },
          "contactPoint": {
            "@type": "ContactPoint",
            "telephone": CONTACT_DETAILS.phone,
            "contactType": "customer support",
            "email": CONTACT_DETAILS.email
          },
          "sameAs": Object.entries(DEFAULT_SOCIAL_LINKS).filter(([k]) => k !== "whatsapp").map(([, href]) => href)
        }),
      },
    ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    // The visitor's language is set before the page is drawn, so these two differ from the ready-made page.
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_LANGUAGE_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Toaster position="top-right" richColors closeButton />
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  // Page text and photos edited in the CMS.
  useEffect(() => void startPageContent(), []);

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isHomepage = pathname === "/";
  // The verification page stands alone: no social bar or message button over it.
  const isStandalone = pathname.replace(/\/+$/, "") === "/verify";

  return (
    <QueryClientProvider client={queryClient}>
      <ScrollProgressBar />
      <div className={isHomepage ? "homepage-layout" : "subpage-layout"}>
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>

      {/* Social links, WhatsApp and call on the page's edge, on phones and laptops alike */}
      {!isStandalone && (
        <div data-site-part className="contents">
          <SocialStrip className="floating-social-sidebar fixed end-0 z-50 -translate-y-1/2" />
        </div>
      )}

      {/* Quick message: the only pop-up form on the site */}
      {!isStandalone && <QuickMessageWidget />}
    </QueryClientProvider>
  );
}
