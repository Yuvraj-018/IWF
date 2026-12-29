import { useMemberSignedIn } from "@/services/memberService";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  Award,
  BarChart2,
  Briefcase,
  Building2,
  ChevronDown,
  Facebook,
  FileCheck,
  Globe,
  Handshake,
  Heart,
  Home,
  IndianRupee,
  Instagram,
  Landmark,
  Layers,
  Leaf,
  Linkedin,
  Lock,
  Mail,
  MapPin,
  Menu,
  Phone,
  Scale,
  ShieldCheck,
  Target,
  Twitter,
  UserCheck,
  Users,
  X,
  Youtube,
} from "lucide-react";
import { toFormLink } from "@/components/forms/RoleFormModal";
import type { RoleType } from "@/components/forms/RoleFormModal";
import { useSiteSettings } from "@/hooks/useSiteSettings";

export { RoleFormModal } from "@/components/forms/RoleFormModal";
export type { RoleType } from "@/components/forms/RoleFormModal";
import { TranslateButton, useCurrentLanguage, getLocalizedAddress } from "@/components/TranslateButton";
import newLogo from "@/assets/new logo.png";

export const NAV_ITEMS = [
  "Home",
  "About Us",
  "Our Programs",
  "Media",
  "Get Involved",
  "Careers",
  "Contact Us",
];

export interface MegaSection {
  cols: number;
  items: string[];
}

export const MEGA_DATA: Record<string, MegaSection> = {
  "About Us": {
    cols: 3,
    items: [
      "Overview",
      "Legal Status & Registration",
      "Governance & Transparency",
      "Leadership & Management",
      "ISLAH Community",
    ],
  },
  "Our Programs": {
    cols: 2,
    items: [
      "All Our Programs",
      "All Our Campaigns",
    ],
  },
  "What We Do": {
    cols: 3,
    items: [
      "Education & Learning",
      "Healthcare & Well-being",
      "Women & Youth Empowerment",
      "Skills, Livelihoods & Entrepreneurship",
      "Social Justice & Legal Empowerment",
      "Agriculture & Rural Livelihoods",
      "Environment & Sustainable Development",
      "Humanitarian Relief & Rehabilitation",
      "View All Programs",
    ],
  },
  "Our Campaigns": {
    cols: 3,
    items: [
      "Shiksha Na Ruke",
      "Har Pal Anmol Hai",
      "Pari Ki Udaan",
      "Swabhimaan",
      "Taiyyari Kal Ki",
      "View All Campaigns",
    ],
  },
  Media: {
    cols: 3,
    items: [
      "Media Hub",
      "Outcomes & Impact",
      "Success Stories",
      "News & Events",
      "Annual Reports",
      "Photo & Video Gallery",
    ],
  },
  "Get Involved": {
    cols: 3,
    items: [
      "Volunteer With Us",
      "Partner With Us",
      "Become a Member",
      "Sponsor a Programme",
      "Become a Mentor",
      "Donate & Support",
    ],
  },
};

function getTopNavHref(item: string) {
  if (item === "Home") return "/";
  if (item === "About Us") return "/about";
  if (item === "Our Programs" || item === "Our Program" || item === "What We Do" || item === "Programs") return "/programs";
  if (item === "Our Campaigns" || item === "Campaigns") return "/campaign";
  if (item === "Impact" || item === "Outcomes") return "/media/outcomes";
  if (item === "Become a Member" || item === "Membership" || item === "ISLAH Community") return "/about/community";
  if (item === "Media") return "/media";
  if (item === "Get Involved") return "/get-involved";
  if (item === "Careers") return "/careers";
  if (item === "Contact Us") return "/contact";
  return "#";
}

function getMegaHref(menu: string, item: string) {
  // Our Programs
  if ((menu === "Our Programs" || menu === "Our Program") && (item === "All Our Programs" || item === "What We Do" || item === "All Programs")) return "/programs";
  if ((menu === "Our Programs" || menu === "Our Program") && (item === "All Our Campaigns" || item === "Our Campaigns" || item === "Campaigns")) return "/campaign";
  // About Us (6 canonical sub-pages)
  if (menu === "About Us" && item === "Overview") return "/about";
  if (menu === "About Us" && item === "Legal Status & Registration") return "/about/legal-status";
  if (menu === "About Us" && item === "Governance & Transparency") return "/about/governance";
  if (menu === "About Us" && item === "Leadership & Management") return "/about/leadership";
  if (menu === "About Us" && (item === "ISLAH Community" || item === "Community" || item === "Become a Member")) return "/about/community";
  if (menu === "About Us" && item === "Vision 2047") return "/about/vision-2047";
  if (menu === "About Us" && (item === "Member & Donor" || item === "Members & Donors" || item === "Members & Supporters")) return "/about/community?tab=members";
  if (menu === "About Us" && (item === "Partner & Sponsor" || item === "Our Partners & Donors" || item === "Partners & Donors" || item === "Our Partners & Sponsors")) return "/about/community?tab=partners";
  if (menu === "About Us" && item === "Our Objective & Vision") return "/about/objective-and-vision";
  if (menu === "About Us" && item === "Membership Policy") return "/about/community#status";
  // What We Do (Canonical 8 Focus Sectors + View All)
  if (menu === "What We Do" && (item === "View All Programs" || item === "All Programs" || item === "Our Programs")) return "/programs";
  if (menu === "What We Do" && (item === "Education & Learning" || item === "Education")) return "/programs/education";
  if (menu === "What We Do" && (item === "Healthcare & Well-being" || item === "Health Care" || item === "Healthcare")) return "/programs/healthcare";
  if (menu === "What We Do" && (item === "Women & Youth Empowerment" || item === "Women Empowerment")) return "/programs/women-empowerment";
  if (menu === "What We Do" && (item === "Skills, Livelihoods & Entrepreneurship" || item === "Skills Development" || item === "Skills & Livelihoods")) return "/programs/skills-development";
  if (menu === "What We Do" && (item === "Social Justice & Legal Empowerment" || item === "Social Justice")) return "/programs/social-justice";
  if (menu === "What We Do" && (item === "Agriculture & Rural Livelihoods" || item === "Agriculture & Rural Livelihood" || item === "Agriculture")) return "/programs/agriculture";
  if (menu === "What We Do" && (item === "Environment & Sustainable Development" || item === "Environment & Sustainability" || item === "Environment")) return "/programs/environment";
  if (menu === "What We Do" && (item === "Humanitarian Relief & Rehabilitation" || item === "Relief & Rehabilitation" || item === "Relief")) return "/programs/relief-and-rehabilitation";
  if (menu === "What We Do" && item === "Entrepreneur Development") return "/programs/entrepreneur-development";
  // Our Campaigns
  if (menu === "Our Campaigns" && item === "Shiksha Na Ruke") return "/campaign/shiksha-na-ruke";
  if (menu === "Our Campaigns" && item === "Har Pal Anmol Hai") return "/campaign/har-pal-anmol-hai";
  if (menu === "Our Campaigns" && item === "Pari Ki Udaan") return "/campaign/pari-ki-udaan";
  if (menu === "Our Campaigns" && (item === "Swabhimaan" || item === "Swabhiman")) return "/campaign/swabhimaan";
  if (menu === "Our Campaigns" && (item === "Taiyyari Kal Ki" || item === "Tayyari Kal Ki")) return "/campaign/taiyyari-kal-ki";
  if (menu === "Our Campaigns" && item === "View All Campaigns") return "/campaign";
  // Programs
  if (menu === "Programs" && item === "View All Programs") return "/programs";
  // Media & Updates (Consolidated Canonical Destinations)
  if (menu === "Media" && (item === "Media Hub" || item === "Overview" || item === "Media")) return "/media";
  if (menu === "Media" && (item === "Outcomes & Impact" || item === "Our Outcomes" || item === "Outcomes" || item === "Impact Statistics" || item === "Impact" || item === "Our Impact")) return "/media/outcomes";
  if (menu === "Media" && item === "Success Stories") return "/media/success-stories";
  if (menu === "Media" && (item === "News & Events" || item === "Latest Updates" || item === "Press Releases" || item === "Press Release")) return "/media/news-and-events";
  if (menu === "Media" && item === "Annual Reports") return "/media/annual-reports";
  if (menu === "Media" && (item === "Photo & Video Gallery" || item === "Gallery" || item === "Photo Gallery")) return "/media/gallery";
  // Get Involved
  if (menu === "Get Involved" && item === "Careers & Opportunities") return "/careers";
  if (menu === "Get Involved" && item === "Donate & Support") return "/donate-and-support";
  if (menu === "Get Involved" && item === "Volunteer With Us") return "/volunteer#volunteer-form";
  if (menu === "Get Involved" && item === "Partner With Us") return "/partner#partner-form";
  if (menu === "Get Involved" && item === "Sponsor a Programme") return "/sponsor#sponsor-form";
  if (menu === "Get Involved" && item === "Become a Mentor") return "/mentor#mentor-form";
  if (menu === "Get Involved" && item === "Become a Member") return "/membership#membership-form";
  // Contact
  if (item === "Contact Us") return "/contact";
  return "#";
}


export function NotificationTicker() {
  const { settings } = useSiteSettings();
  // Only the announcements saved in the CMS (Announcement Bar): active items inside their start/end
  // window, in the CMS order. With none live, the bar is hidden; there is no built-in fallback list.
  const now = Date.now();
  const saved = (settings.announcements?.items || []).filter((a) => a?.text?.trim());
  const items = saved
    .filter(
      (a) =>
        a.active !== false &&
        (!a.startsAt || new Date(a.startsAt).getTime() <= now) &&
        (!a.endsAt || new Date(a.endsAt).getTime() >= now)
    )
    .sort((x, y) => (y.priority || 0) - (x.priority || 0))
    .map((a) => ({ text: a.text.trim(), href: toFormLink(a.link?.trim() || "#") }));
  if (!items.length) return null;
  const loopItems = [...items, ...items];

  return (
    <div data-site-part className="bg-gradient-to-r from-[#0f1b2d] via-[#1c558c] to-[#2b88d8] text-white py-2 overflow-hidden flex items-center relative select-none border-b border-white/10 shadow-sm group">
      <div className="bg-red-600 text-[10px] uppercase px-2 py-0.5 rounded font-black tracking-wider shadow z-10 shrink-0 ml-4 mr-4 animate-pulse">
        NEW
      </div>
      <div className="flex-1 overflow-hidden relative w-full">
        <div className="flex whitespace-nowrap animate-marquee group-hover:[animation-play-state:paused]">
          {loopItems.map((item, i) => (
            <a
              key={i}
              href={item.href}
              className="inline-flex items-center gap-3 hover:underline underline-offset-2 text-white"
            >
              <span className="text-sm font-semibold italic tracking-wide px-3 text-white">{item.text}</span>
              <span className="text-white/60 text-base px-1">◆</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

interface UtilityBarProps {
  lang?: "en" | "hi";
  setLang?: (l: "en" | "hi") => void;
}

export function UtilityBar({ lang = "en", setLang }: UtilityBarProps) {
  return null;
}

export function Header() {
  const currentLang = useCurrentLanguage();
  const memberSignedIn = useMemberSignedIn();
  const { socialLinks: menuSocial, contactDetails: menuContact } = useSiteSettings();
  void currentLang; // the address stays in English in every language
  // Address under the logo: the administrative office saved in the CMS (Website Pages → Contact).
  const localizedAddress = useSiteSettings().org.adminOffice;
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 80);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      document.body.classList.add("mobile-nav-open");
    } else {
      document.body.classList.remove("mobile-nav-open");
    }
    return () => {
      document.body.classList.remove("mobile-nav-open");
    };
  }, [mobileOpen]);

  useEffect(() => {
    setMobileOpen(false);
    document.body.classList.remove("mobile-nav-open");
  }, [pathname]);

  const openMenu = useCallback((name: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setActiveMenu(MEGA_DATA[name] ? name : null);
  }, []);

  const scheduleClose = useCallback(() => {
    closeTimer.current = setTimeout(() => setActiveMenu(null), 180);
  }, []);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const hasDropdown = activeMenu && MEGA_DATA[activeMenu];

  const isRouteActive = (item: string) =>
    (item === "Home" && pathname === "/") ||
    (item === "About Us" && pathname.startsWith("/about")) ||
    ((item === "Our Programs" || item === "Our Program") && (pathname.startsWith("/programs") || pathname.startsWith("/campaign"))) ||
    ((item === "Our Campaigns" || item === "All Our Campaigns") && pathname.startsWith("/campaign")) ||
    (item === "Become a Member" && pathname.startsWith("/membership")) ||
    (item === "Media" && (pathname.startsWith("/media") || pathname.startsWith("/news-and-events") || pathname.startsWith("/gallery"))) ||
    (item === "Get Involved" &&
      ["/get-involved", "/volunteer", "/partner", "/sponsor", "/mentor", "/membership", "/donate"].some((p) => pathname.startsWith(p))) ||
    (item === "Careers" && pathname.startsWith("/careers")) ||
    (item === "Contact Us" && pathname.startsWith("/contact")) ||
    ((item === "What We Do" || item === "All Our Programs") && pathname.startsWith("/programs"));

  const getHeaderHref = (item: string) => {
    return getTopNavHref(item);
  };

  const handleHeaderClick = (_item: string, _event: MouseEvent<HTMLAnchorElement>) => {
    setActiveMenu(null);
  };

  return (
    <div data-site-part className="contents">
      {/* White Branding Logo Banner (Scrolls away) */}
      <div className="bg-white py-4 border-b border-gray-100 relative z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-6 flex items-center justify-center relative">
          <a href="/" className="flex flex-col md:flex-row items-center gap-4 md:gap-6 group text-center md:text-left" aria-label="Islah Home">
            <img src={newLogo} alt="Islah Logo" className="h-16 md:h-20 w-auto object-contain transition-transform group-hover:scale-105 shrink-0" />
            <div className="flex flex-col items-center md:items-start notranslate brand-fixed" translate="no" dir="ltr">
              <span className="text-xl md:text-3xl font-extrabold text-[#0b1f3b] tracking-wide font-sans leading-tight text-center md:text-left notranslate" translate="no" dir="ltr">
                ISLAH
              </span>
              <span className="text-xs md:text-sm font-semibold italic text-brand-orange mt-1.5 leading-none text-center md:text-left notranslate" translate="no" dir="ltr">
                Knowledge, Opportunity, A Better Future.
              </span>
              <span className="text-[10px] md:text-xs text-gray-500 font-medium mt-1.5 leading-none text-center md:text-left notranslate address-fixed" dir="ltr" translate="no">
                {localizedAddress}
              </span>
            </div>
          </a>

          {/* Top-Right Language Dropdown as shown in Screenshot 1 */}
          <div className="hidden md:flex items-center absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-30 notranslate" translate="no">
            <TranslateButton />
          </div>
        </div>
      </div>
      {/* Dark Themed Menu Navbar (Sticky) */}
      <header className="bg-[#071527] text-white sticky top-0 z-50 shadow-md transition-all duration-200 py-1 relative">
        <div className="max-w-7xl mx-auto px-4 flex items-center justify-between">

          {/* Left Group: Nav Links */}
          <nav className="hidden lg:flex items-center min-w-0 xl:gap-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const hasMega = !!MEGA_DATA[item];
              const isActive = activeMenu === item;
              const label = item === "Home" ? (
                <span className="flex items-center gap-1.5 font-bold">
                  <Home className="w-4 h-4 text-[#f97316]" /> <span className="notranslate" translate="no" dir="ltr">Islah</span>
                </span>
              ) : (
                item
              );

              return (
                <div
                  key={item}
                  onMouseEnter={() => hasMega && openMenu(item)}
                  onMouseLeave={hasMega ? scheduleClose : undefined}
                >
                  <a
                    href={getHeaderHref(item)}
                    className={`relative flex items-center gap-1 xl:gap-1.5 font-semibold text-[14px] xl:text-sm leading-tight transition-all px-2 xl:px-3 py-3 rounded-md group ${
                      isRouteActive(item) ? "text-white bg-white/10" : "text-white/90 hover:text-white hover:bg-white/10"
                    }`}
                    onClick={(event) => {
                      handleHeaderClick(item, event);
                      if (!hasMega) {
                        setActiveMenu(null);
                      }
                    }}
                  >
                    {label}
                    {hasMega && (
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                          isActive ? "rotate-180 text-white" : "text-white/60"
                        }`}
                      />
                    )}
                    {/* Sliding underline */}
                    <span className="absolute bottom-1 left-2 right-2 xl:left-3 xl:right-3 h-[2px] bg-brand-orange scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-200 ease-out" />
                  </a>
                </div>
              );
            })}
          </nav>

          {/* Right Group: Translate on scroll/mobile (shrunk to logo), Donate Button & Mobile Hamburger */}
          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0 py-1.5 ml-auto lg:ml-0">
            <div className={isScrolled ? "block shrink-0" : "block md:hidden shrink-0"}>
              <TranslateButton isFloating={true} />
            </div>
            <a
              href="/my-account"
              className="hidden sm:inline-flex text-white/85 hover:text-white font-semibold text-[11px] sm:text-xs md:text-sm px-2 py-1.5 rounded-md border border-white/25 hover:border-white/60 transition-colors shrink-0 whitespace-nowrap"
            >
              {memberSignedIn ? "My Account" : "Login"}
            </a>
            <a
              href="/donate#donation-form"
              className="bg-[#f97316] hover:bg-orange-600 text-white font-bold text-[11px] sm:text-xs md:text-sm px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-md shadow-md transition-all hover:scale-105 active:scale-95 uppercase tracking-wide shrink-0 whitespace-nowrap"
            >
              DONATE NOW
            </a>
            <button
              className="lg:hidden p-2 text-white/80 hover:text-white transition-colors cursor-pointer"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle Navigation Menu"
            >
              {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Full-Width Mega Menu Dropdown Window */}
        {activeMenu && MEGA_DATA[activeMenu] && (
          <div
            className="hidden lg:block absolute top-full left-0 right-0 w-full bg-white border-b-2 border-brand-orange shadow-2xl text-slate-800 z-50 animate-in fade-in slide-in-from-top-1 duration-150 py-6 px-4 md:px-8"
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
          >
            <div className="max-w-7xl mx-auto">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-orange"></span>
                  <span className="text-xs font-extrabold uppercase tracking-widest text-[#0b1f3b]">
                    {activeMenu}
                  </span>
                </div>
                <span className="text-xs text-gray-400 font-medium">Quick Links</span>
              </div>
              <div
                className={`grid gap-6 md:gap-8 ${activeMenu === "Our Programs" ? "max-w-md" : ""}`}
                style={{ gridTemplateColumns: `repeat(${MEGA_DATA[activeMenu].cols}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: MEGA_DATA[activeMenu].cols }).map((_, colIndex) => {
                  const subItems = MEGA_DATA[activeMenu].items;
                  const colsCount = MEGA_DATA[activeMenu].cols;
                  const itemsPerCol = Math.ceil(subItems.length / colsCount);
                  const colItems = subItems.slice(colIndex * itemsPerCol, (colIndex + 1) * itemsPerCol);
                  return (
                    <div key={colIndex} className="flex flex-col gap-3">
                      {colItems.map((subItem, subIdx) => (
                        <a
                          key={subItem}
                          href={getMegaHref(activeMenu, subItem)}
                          className="flex items-center gap-2 text-slate-900 font-bold hover:text-brand-orange text-sm md:text-base hover:translate-x-1.5 transition-all duration-200 group"
                          style={{
                            transitionDelay: `${(colIndex * 3 + subIdx) * 15}ms`,
                          }}
                          onClick={() => setActiveMenu(null)}
                        >
                          <span className="text-brand-orange text-sm font-semibold group-hover:translate-x-0.5 transition-transform">→</span>
                          {subItem}
                        </a>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden flex flex-col bg-white animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-[#0b1f3b] text-white">
            <div className="flex items-center gap-2.5">
              <Leaf className="w-6 h-6 text-brand-green fill-brand-green/20" />
              <div className="flex flex-col leading-none">
                <span className="font-extrabold text-white text-base">Islah</span>
                <span className="font-semibold text-[8px] text-white/70 tracking-wider">ISLAH WELFARE FOUNDATION</span>
              </div>
            </div>
            <button
              onClick={() => setMobileOpen(false)}
              className="p-1.5 text-white/80 hover:text-white transition-colors rounded cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Language Selector Row inside Mobile Menu */}
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">Language</span>
            <TranslateButton />
          </div>

          <div className="flex-1 overflow-y-auto">
          <nav className="py-2" aria-label="Mobile navigation items">
            {NAV_ITEMS.map((item) => {
              const hasMega = !!MEGA_DATA[item];
              const isExpanded = mobileExpanded === item;
              return (
                <div key={item} className="border-b border-slate-100 last:border-0">
                  <div className="flex items-center">
                    <a
                      href={getHeaderHref(item)}
                      className="flex-1 px-5 py-3.5 text-sm font-semibold text-slate-800 hover:text-brand-green transition-colors"
                      onClick={(event) => {
                        handleHeaderClick(item, event);
                        if (event.defaultPrevented) {
                          setMobileOpen(false);
                          return;
                        }
                        if (!hasMega) setMobileOpen(false);
                        else setMobileExpanded(isExpanded ? null : item);
                      }}
                    >
                      {item === "Home" ? (
                        <span className="flex items-center gap-1.5 font-bold">
                          <Home className="w-4 h-4 text-[#f97316]" /> Islah
                        </span>
                      ) : (
                        item
                      )}
                    </a>
                    {hasMega && (
                      <button
                        onClick={() => setMobileExpanded(isExpanded ? null : item)}
                        className="px-4 py-3.5 text-slate-400 hover:text-brand-green transition-colors cursor-pointer"
                        aria-label={`${isExpanded ? "Collapse" : "Expand"} ${item}`}
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? "rotate-180 text-brand-green" : ""}`} />
                      </button>
                    )}
                  </div>
                  {hasMega && isExpanded && (
                    <div className="bg-slate-50 border-l-4 border-brand-green ml-4 mr-2 rounded-sm mb-1.5 py-1">
                      {MEGA_DATA[item].items.map((sub) => (
                        <a
                          key={sub}
                          href={getMegaHref(item, sub)}
                          className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:text-brand-green hover:bg-white transition-all"
                          onClick={() => setMobileOpen(false)}
                        >
                          <span className="text-brand-orange text-xs">→</span>
                          {sub}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="pl-4 pr-12 pt-3 pb-24 space-y-2">
            <a
              href="/my-account"
              onClick={() => setMobileOpen(false)}
              className="block text-center w-full border border-slate-300 text-[#071527] font-bold py-2.5 rounded transition-colors text-sm"
            >
              {memberSignedIn ? "My Account" : "Login"}
            </a>
            <a
              href="/donate#donation-form"
              onClick={() => setMobileOpen(false)}
              className="block text-center w-full bg-[#f97316] hover:bg-orange-600 text-white font-bold py-3 rounded transition-colors uppercase tracking-wide text-sm"
            >
              DONATE NOW
            </a>
          </div>
          </div>

          {/* Social links, call and WhatsApp on the right edge (same style as the desktop sidebar) */}
          <div className="absolute right-0 bottom-3 flex flex-col shadow-2xl rounded-l-xl overflow-hidden select-none">
            {[
              { Icon: Facebook, color: "bg-[#1877f2]", href: menuSocial.facebook, name: "Facebook" },
              { Icon: Twitter, color: "bg-[#1da1f2]", href: menuSocial.twitter, name: "Twitter / X" },
              { Icon: Instagram, color: "bg-gradient-to-tr from-[#f9cb2f] via-[#e5195f] to-[#8134af]", href: menuSocial.instagram, name: "Instagram" },
              { Icon: Linkedin, color: "bg-[#0077b5]", href: menuSocial.linkedin, name: "LinkedIn" },
              { Icon: Youtube, color: "bg-[#ff0000]", href: menuSocial.youtube, name: "YouTube" },
            ]
              .filter((x) => x.href)
              .map(({ Icon, color, href, name }) => (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={name}
                  className={`${color} w-9 h-9 flex items-center justify-center text-white`}
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            {menuSocial.whatsapp && (
              <a
                href={menuSocial.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="bg-[#25d366] w-9 h-9 flex items-center justify-center text-white"
              >
                <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.965C16.59 2.012 14.12 1 11.48 1H11.43c-5.438 0-9.863 4.372-9.867 9.802-.001 1.73.457 3.41 1.32 4.91L1.87 20.89l5.35-1.4c1.55.932 3.125 1.42 4.675 1.42.01 0 .02 0 .03 0zm10.457-7.233c-.29-.145-1.716-.848-1.982-.946-.265-.098-.458-.147-.65.145-.192.291-.745.946-.913 1.137-.168.19-.336.213-.626.069-.29-.145-1.225-.452-2.333-1.443-.862-.77-1.443-1.721-1.61-2.011-.169-.29-.017-.447.127-.591.13-.13.29-.339.436-.508.145-.17.193-.29.29-.485.097-.193.048-.363-.024-.508-.072-.145-.65-1.573-.89-2.152-.234-.567-.473-.488-.65-.497-.168-.008-.36-.01-.553-.01-.193 0-.507.073-.77.362-.266.29-.988.966-.988 2.356 0 1.39 1.01 2.73 1.15 2.91.144.19 1.989 3.046 4.819 4.264.673.29 1.2.463 1.61.593.676.215 1.29.185 1.776.113.54-.08 1.716-.7 1.961-1.374.246-.675.246-1.253.173-1.373-.073-.12-.265-.193-.555-.338z" />
                </svg>
              </a>
            )}
            {menuContact.phone && (
              <a
                href={`tel:${menuContact.phone.replace(/\s+/g, "")}`}
                aria-label="Call us"
                className="bg-[#0b1f3b] w-10 h-10 flex items-center justify-center text-white"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Footer({ onOpenModal }: { onOpenModal?: (type: any) => void }) {
  const currentLang = useCurrentLanguage();
  const { socialLinks, contactDetails, org } = useSiteSettings();
  // Footer address: the administrative office saved in the CMS (Website Pages → Contact).
  const footerAddress = org.adminOffice;
  const localizedAddress = footerAddress;
  void currentLang;
  const quickLinks = [
    ["Home", "/"],
    ["About Us", "/about"],
    ["Our Programs", "/programs"],
    ["Outcomes & Impact", "/media/outcomes"],
    ["Media & News", "/media"],
    ["Contact Us", "/contact"],
    ["Donate Now", "/donate#donation-form"],
    ["Login", "/my-account"],
  ];

  const ourWorkLinks = [
    ["Education & Learning", "/programs/education"],
    ["Healthcare & Well-being", "/programs/healthcare"],
    ["Women & Youth Empowerment", "/programs/women-empowerment"],
    ["Skills & Livelihoods", "/programs/skills-development"],
    ["Relief & Rehabilitation", "/programs/relief-and-rehabilitation"],
    ["View All Programs", "/programs"],
  ];

  return (
    <footer data-site-part className="w-full">
      {/* 6 Core Values Strip */}
      <div className="bg-[#07162c] text-white border-t border-b border-white/10 py-5 px-4 md:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 lg:divide-x divide-white/10 gap-3 lg:gap-0">
          {[
            {
              Icon: ShieldCheck,
              title: "TRANSPARENCY",
              desc: "We are open and accountable",
              link: "/financial-transparency-policy",
            },
            {
              Icon: Users,
              title: "ACCOUNTABILITY",
              desc: "We answer to the communities we serve",
              link: "/code-of-conduct",
            },
            {
              Icon: Handshake,
              title: "RESPONSIBLE ACTION",
              desc: "We act with integrity and compassion",
              link: "/policies",
            },
            {
              Icon: IndianRupee,
              title: "FINANCIAL TRANSPARENCY",
              desc: "We ensure responsible use of resources",
              link: "/financial-transparency-policy",
            },
            {
              Icon: Landmark,
              title: "GOVERNANCE",
              desc: "We follow good governance practices",
              link: "/about/legal-status",
            },
            {
              Icon: FileCheck,
              title: "POLICIES",
              desc: "Guided by policies, driven by values",
              link: "/policies",
            },
          ].map(({ Icon, title, desc, link }, idx) => (
            <a
              key={title}
              href={link}
              className={`flex items-center gap-2.5 px-2.5 py-2.5 md:py-1 hover:bg-white/5 transition-colors group ${
                idx !== 0 ? "md:pl-3.5" : ""
              }`}
            >
              <div className="w-9 h-9 rounded-full border border-sky-400/40 bg-sky-950/50 text-sky-400 flex items-center justify-center shrink-0 group-hover:border-sky-400 group-hover:scale-105 transition-all">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-black text-[11px] xl:text-[12px] tracking-wide text-white leading-tight uppercase group-hover:text-brand-orange transition-colors">
                  {title}
                </div>
                <div className="text-[10px] text-white/70 font-normal leading-snug mt-0.5">
                  {desc}
                </div>
              </div>
            </a>
          ))}
        </div>
      </div>

      <div className="bg-[#0b1f3b] text-white py-12 px-4 md:px-10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3 notranslate brand-fixed" translate="no" dir="ltr">
              <div className="bg-white rounded-xl p-1.5 shrink-0">
                <img src={newLogo} alt="ISLAH Logo" className="h-10 w-auto object-contain" />
              </div>
              <div className="flex flex-col">
                <span className="font-extrabold text-2xl tracking-widest text-white leading-none notranslate" translate="no" dir="ltr">ISLAH</span>
                <span className="font-medium text-[11px] tracking-wide text-white/70 mt-0.5 notranslate" translate="no" dir="ltr">Knowledge, Opportunity, A Better Future.</span>
              </div>
            </div>
            <div className="text-brand-orange font-medium text-sm">Care | Empower | Uplift</div>
            <p className="text-white text-sm leading-relaxed">
              Islah empowers underprivileged communities through education, healthcare, women empowerment, skill development and social welfare initiatives.
            </p>
            <div>
              <span className="block text-xs font-bold tracking-widest text-white uppercase mb-2">Follow Us</span>
              <div className="flex gap-2">
                {[
                  { Icon: Facebook, color: "bg-[#1877f2] hover:bg-[#166fe5]", href: socialLinks.facebook || "https://www.facebook.com/islahindia/", label: "Facebook" },
                  { Icon: Instagram, color: "bg-gradient-to-tr from-[#f9cb2f] via-[#e5195f] to-[#8134af] hover:opacity-90", href: socialLinks.instagram || "https://www.instagram.com/islahindia/", label: "Instagram" },
                  { Icon: Youtube, color: "bg-[#ff0000] hover:bg-[#e60000]", href: socialLinks.youtube || "https://www.youtube.com/channel/UC5sty9L25QQwC89JwGmEIVw/", label: "YouTube" },
                  { Icon: Linkedin, color: "bg-[#0077b5] hover:bg-[#00669c]", href: socialLinks.linkedin || "https://www.linkedin.com/in/islahindia/", label: "LinkedIn" },
                  { Icon: Twitter, color: "bg-[#1da1f2] hover:bg-[#0d95e8]", href: socialLinks.twitter || "https://x.com/islahindia/", label: "Twitter / X" },
                ].map((s, i) => (
                  <a key={i} href={s.href} target="_blank" rel="noopener noreferrer" className={`w-7 h-7 rounded-full ${s.color} flex items-center justify-center text-white transition-all duration-200 shadow-sm`} aria-label={s.label}>
                    <s.Icon className="w-3.5 h-3.5" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Section 1: Quick Links */}
          <div className="space-y-4">
            <h4 className="flex items-center gap-2 text-white font-semibold text-sm uppercase border-l-2 border-brand-orange pl-2 tracking-wide">
              <Leaf className="w-4 h-4 text-brand-orange" /> Quick Links
            </h4>
            <ul className="space-y-3">
              {quickLinks.map(([label, href]) => (
                <li key={label}>
                  <a href={href} className="flex items-start text-white text-sm leading-snug hover:text-brand-orange hover:translate-x-1 transition-all duration-200">
                    <span className="text-brand-orange text-xs mr-2 mt-0.5 shrink-0 select-none">→</span>
                    <span>{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Section 2: Get Involved */}
          <div className="space-y-4">
            <h4 className="flex items-center gap-2 text-white font-semibold text-sm uppercase border-l-2 border-brand-orange pl-2 tracking-wide">
              <Building2 className="w-4 h-4 text-brand-orange" /> Get Involved
            </h4>
            <ul className="space-y-3">
              {(
                [
                  { label: "Volunteer With Us", href: "/volunteer#volunteer-form" },
                  { label: "Partner With Us", href: "/partner#partner-form" },
                  { label: "Sponsor a Programme", href: "/sponsor#sponsor-form" },
                  { label: "Become a Mentor", href: "/mentor#mentor-form" },
                  { label: "Become a Member", href: "/membership#membership-form" },
                  { label: "Donate & Support", href: "/donate-and-support" },
                  { label: "Careers & Opportunities", href: "/careers" },
                ] as Array<{ label: string; href?: string; type?: RoleType }>
              ).map((item) => (
                <li key={item.label}>
                  {item.href ? (
                    <a
                      href={item.href}
                      className="flex items-start text-left text-white text-sm leading-snug hover:text-brand-orange hover:translate-x-1 transition-all duration-200"
                    >
                      <span className="text-brand-orange text-xs mr-2 mt-0.5 shrink-0 select-none">→</span>
                      <span>{item.label}</span>
                    </a>
                  ) : (
                    <button
                      onClick={() => onOpenModal?.(item.type as RoleType)}
                      className="flex items-start text-left text-white text-sm leading-snug hover:text-brand-orange hover:translate-x-1 transition-all duration-200 cursor-pointer"
                    >
                      <span className="text-brand-orange text-xs mr-2 mt-0.5 shrink-0 select-none">→</span>
                      <span>{item.label}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Section 3: Our Work */}
          <div className="space-y-4">
            <h4 className="flex items-center gap-2 text-white font-semibold text-sm uppercase border-l-2 border-brand-orange pl-2 tracking-wide">
              <Briefcase className="w-4 h-4 text-brand-orange" /> Our Work
            </h4>
            <ul className="space-y-3">
              {ourWorkLinks.map(([label, href]) => (
                <li key={label}>
                  <a href={href} className="flex items-start text-white text-sm leading-snug hover:text-brand-orange hover:translate-x-1 transition-all duration-200">
                    <span className="text-brand-orange text-xs mr-2 mt-0.5 shrink-0 select-none">→</span>
                    <span>{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column */}
          <div className="space-y-4 notranslate address-fixed" translate="no" dir="ltr">
            <h4 className="flex items-center gap-2 text-white font-semibold text-sm uppercase border-l-2 border-brand-orange pl-2 tracking-wide notranslate" translate="no" dir="ltr">
              <Phone className="w-4 h-4 text-brand-orange" /> Contact Us
            </h4>
            <div className="space-y-3 text-white text-sm notranslate" translate="no" dir="ltr">
              <div className="flex gap-2 items-start">
                <MapPin className="w-4 h-4 mt-0.5 text-brand-orange shrink-0" />
                <span className="notranslate" dir="ltr" translate="no">{footerAddress}</span>
              </div>
              <div className="flex gap-2 items-center">
                <Phone className="w-4 h-4 text-brand-orange shrink-0" />
                <span className="notranslate" dir="ltr" translate="no">{contactDetails.phone}</span>
              </div>
              <div className="flex gap-2 items-center">
                <Mail className="w-4 h-4 text-brand-orange shrink-0" />
                <span className="notranslate" dir="ltr" translate="no">{contactDetails.email}</span>
              </div>
              <div className="flex gap-2 items-center">
                <Globe className="w-4 h-4 text-brand-orange shrink-0" />
                <a href="/" className="hover:text-brand-orange transition-colors notranslate" translate="no" dir="ltr">{org.website}</a>
              </div>
            </div>
            <a
              href="/donate#donation-form"
              className="w-full mt-5 bg-[#f97316] hover:bg-orange-600 text-white font-bold py-3 rounded-md flex items-center justify-center gap-2 transition-all duration-200"
            >
              <Heart className="w-4 h-4 fill-white" /> DONATE NOW
            </a>
          </div>
        </div>
      </div>

      {/* Small Bottom Strip Footer with Legal & Policies */}
      <div className="bg-[#091f12] py-4 px-4 md:px-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white">
          <div className="notranslate" translate="no" dir="ltr">© 2026 Islah Welfare Foundation. All Rights Reserved.</div>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[11px] sm:text-xs">
            <span className="text-brand-orange font-bold">Legal &amp; Policies:</span>
            <a href="/disclaimer" className="hover:text-brand-orange transition-colors">Disclaimer</a>
            <span>|</span>
            <a href="/policies" className="hover:text-brand-orange transition-colors">All Policies</a>
            <span>|</span>
            <a href="/terms-and-conditions" className="hover:text-brand-orange transition-colors">Terms &amp; Conditions</a>
            <span>|</span>
            <a href="/financial-transparency-policy" className="hover:text-brand-orange transition-colors">Financial Transparency</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
