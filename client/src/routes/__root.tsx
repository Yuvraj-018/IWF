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
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  Youtube,
  Home,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import PageTransition, { ScrollProgressBar } from "@/components/PageTransition";

import { Toaster } from "@/components/ui/sonner";
import { QuickMessageWidget } from "@/components/layout/QuickMessageWidget";
import { DEFAULT_SOCIAL_LINKS, useSiteSettings } from "@/hooks/useSiteSettings";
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
            <span className="text-[120px] sm:text-[160px] font-black text-slate-100 leading-none select-none">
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
  const { socialLinks } = useSiteSettings();

  return (
    <QueryClientProvider client={queryClient}>
      <ScrollProgressBar />
      <div className={isHomepage ? "homepage-layout" : "subpage-layout"}>
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>

      {/* Sticky Social Links Sidebar on Right Edge */}
      {!isStandalone && <div data-site-part className="floating-social-sidebar fixed end-0 top-[62%] -translate-y-1/2 z-50 hidden sm:flex flex-col shadow-2xl rounded-s-xl overflow-hidden select-none">
        {[
          { Icon: Facebook, color: "bg-[#1877f2] hover:bg-[#166fe5]", href: socialLinks.facebook || "https://www.facebook.com/islahindia/", name: "Facebook" },
          { Icon: Twitter, color: "bg-[#1da1f2] hover:bg-[#0d95e8]", href: socialLinks.twitter || "https://x.com/islahindia/", name: "Twitter / X" },
          { Icon: Instagram, color: "bg-gradient-to-tr from-[#f9cb2f] via-[#e5195f] to-[#8134af]", href: socialLinks.instagram || "https://www.instagram.com/islahindia/", name: "Instagram" },
          { Icon: Linkedin, color: "bg-[#0077b5] hover:bg-[#00669c]", href: socialLinks.linkedin || "https://www.linkedin.com/in/islahindia/", name: "LinkedIn" },
          { Icon: Youtube, color: "bg-[#ff0000] hover:bg-[#e60000]", href: socialLinks.youtube || "https://www.youtube.com/channel/UC5sty9L25QQwC89JwGmEIVw/", name: "YouTube" },
        ].map((social, i) => (
          <a
            key={i}
            href={social.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${social.color} w-8 h-8 md:w-9 md:h-9 flex items-center justify-center text-white transition-all duration-300 hover:w-11 group`}
            title={social.name}
          >
            <social.Icon className="w-4 h-4 transition-transform duration-300 group-hover:scale-110" />
          </a>
        ))}
        {/* WhatsApp below YouTube in sidebar */}
        <a
          href={socialLinks.whatsapp || "https://wa.me/919811861633"}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-[#25d366] hover:bg-[#20ba5a] w-8 h-8 md:w-9 md:h-9 flex items-center justify-center text-white transition-all duration-300 hover:w-11 group"
          title="WhatsApp"
        >
          <svg className="w-4 h-4 fill-white transition-transform duration-300 group-hover:scale-110" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.965C16.59 2.012 14.12 1 11.48 1H11.43c-5.438 0-9.863 4.372-9.867 9.802-.001 1.73.457 3.41 1.32 4.91L1.87 20.89l5.35-1.4c1.55.932 3.125 1.42 4.675 1.42.01 0 .02 0 .03 0zm10.457-7.233c-.29-.145-1.716-.848-1.982-.946-.265-.098-.458-.147-.65.145-.192.291-.745.946-.913 1.137-.168.19-.336.213-.626.069-.29-.145-1.225-.452-2.333-1.443-.862-.77-1.443-1.721-1.61-2.011-.169-.29-.017-.447.127-.591.13-.13.29-.339.436-.508.145-.17.193-.29.29-.485.097-.193.048-.363-.024-.508-.072-.145-.65-1.573-.89-2.152-.234-.567-.473-.488-.65-.497-.168-.008-.36-.01-.553-.01-.193 0-.507.073-.77.362-.266.29-.988.966-.988 2.356 0 1.39 1.01 2.73 1.15 2.91.144.19 1.989 3.046 4.819 4.264.673.29 1.2.463 1.61.593.676.215 1.29.185 1.776.113.54-.08 1.716-.7 1.961-1.374.246-.675.246-1.253.173-1.373-.073-.12-.265-.193-.555-.338z" />
          </svg>
        </a>
      </div>}

      {/* Quick message: the only pop-up form on the site */}
      {!isStandalone && <QuickMessageWidget />}
    </QueryClientProvider>
  );
}
