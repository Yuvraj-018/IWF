import { useEffect, useRef, useState, type ComponentProps } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PatientCard } from "./PatientCard";

type CardPatient = ComponentProps<typeof PatientCard> & { id: string | number };

/**
 * Responsive Patient Cards:
 * - Mobile (<640px): 1 full card per view, swipeable / clickable arrows & dots.
 * - Tablet (640px-1023px): 2 cards (sm) or 3 cards (md) per view.
 * - Desktop (lg+): 4-column static grid when <=4 patients, 4-card scrollable carousel when >4.
 */
export function PatientCarousel({ patients }: { patients: CardPatient[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [colsPerView, setColsPerView] = useState(1);
  const pausedRef = useRef(false);
  const scrollDesktop = patients.length > 4;

  useEffect(() => {
    const updateCols = () => {
      const w = window.innerWidth;
      if (w >= 1024) setColsPerView(4);
      else if (w >= 768) setColsPerView(3);
      else if (w >= 640) setColsPerView(2);
      else setColsPerView(1);
    };
    updateCols();
    window.addEventListener("resize", updateCols);
    return () => window.removeEventListener("resize", updateCols);
  }, []);

  const totalPositions = Math.max(1, patients.length - colsPerView + 1);

  const step = () => {
    const track = trackRef.current;
    const card = track?.firstElementChild as HTMLElement | null;
    if (!track || !card) return 0;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 12;
    return card.offsetWidth + gap;
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onScroll = () => {
      const s = step();
      if (s) {
        const idx = Math.round(Math.abs(track.scrollLeft) / s);
        setActive(Math.min(Math.max(0, idx), totalPositions - 1));
      }
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    const id = window.setInterval(() => {
      if (desktop.matches || pausedRef.current || document.hidden || patients.length <= 1) return;
      const s = step();
      if (!s) return;
      const atEnd = Math.abs(track.scrollLeft) + track.clientWidth >= track.scrollWidth - 8;
      track.scrollTo({ left: atEnd ? 0 : track.scrollLeft + (getComputedStyle(track).direction === "rtl" ? -s : s), behavior: "smooth" });
    }, 4500);
    return () => {
      window.clearInterval(id);
      track.removeEventListener("scroll", onScroll);
    };
  }, [patients.length, totalPositions]);

  // Clamp active index on breakpoint/data changes
  useEffect(() => {
    if (active >= totalPositions) {
      setActive(Math.max(0, totalPositions - 1));
    }
  }, [active, totalPositions]);

  const pause = () => {
    pausedRef.current = true;
  };
  const resume = () => {
    window.setTimeout(() => {
      pausedRef.current = false;
    }, 6000);
  };

  const goTo = (index: number) => {
    const track = trackRef.current;
    const s = step();
    const clamped = Math.min(Math.max(0, index), totalPositions - 1);
    setActive(clamped);
    if (track && s) {
      track.scrollTo({ left: clamped * s * (getComputedStyle(track).direction === "rtl" ? -1 : 1), behavior: "smooth" });
    }
  };

  const nudge = (dir: 1 | -1) => {
    goTo(active + dir);
  };

  return (
    <div className="relative">
      <div
        ref={trackRef}
        onTouchStart={pause}
        onTouchEnd={resume}
        onMouseEnter={pause}
        onMouseLeave={() => (pausedRef.current = false)}
        className={`flex gap-3 lg:gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth scrollbar-hide pb-1 ${
          scrollDesktop ? "" : "lg:grid lg:grid-cols-4 lg:overflow-visible"
        }`}
      >
        {patients.map((patient) => (
          <div
            key={patient.id}
            className={`snap-start shrink-0 w-full sm:w-[calc((100%-0.75rem)/2)] md:w-[calc((100%-1.5rem)/3)] ${
              scrollDesktop ? "lg:w-[calc((100%-3rem)/4)]" : "lg:w-auto"
            }`}
          >
            <PatientCard {...patient} />
          </div>
        ))}
      </div>

      {/* Desktop side arrows when > 4 patients */}
      {scrollDesktop && (
        <>
          <button
            type="button"
            aria-label="Previous patients"
            onClick={() => nudge(-1)}
            disabled={active <= 0}
            className="hidden lg:flex absolute -start-4 top-[42%] -translate-y-1/2 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-600 hover:text-brand-orange disabled:opacity-0 transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="More patients"
            onClick={() => nudge(1)}
            disabled={active >= totalPositions - 1}
            className="hidden lg:flex absolute -end-4 top-[42%] -translate-y-1/2 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-600 hover:text-brand-orange disabled:opacity-0 transition cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Responsive Controls & Pagination Dots (Mobile/Tablet always, Desktop when > 4) */}
      {totalPositions > 1 && (
        <div
          className={`flex items-center justify-center gap-3 mt-4 ${
            scrollDesktop ? "" : "lg:hidden"
          }`}
        >
          <button
            type="button"
            aria-label="Previous patient"
            onClick={() => nudge(-1)}
            disabled={active <= 0}
            className="lg:hidden w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-700 hover:border-brand-orange hover:text-brand-orange disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-2xs transition cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalPositions }).map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`View patient slide ${i + 1}`}
                onClick={() => goTo(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === active ? "w-6 bg-brand-orange" : "w-2 bg-slate-300 hover:bg-slate-400"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            aria-label="Next patient"
            onClick={() => nudge(1)}
            disabled={active >= totalPositions - 1}
            className="lg:hidden w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-700 hover:border-brand-orange hover:text-brand-orange disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-2xs transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
