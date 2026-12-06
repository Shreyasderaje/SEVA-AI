import {
  ArrowLeft,
  BadgeCheck,
  HandHeart,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  LazyMotion,
  MotionConfig,
  domAnimation,
  useReducedMotion,
} from "motion/react";
import { div, p, ul } from "motion/react-m";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { DotMatrixHands } from "@/features/home/DotMatrixHands";

const m = { div, p, ul };
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

const TRUST_HIGHLIGHTS = [
  {
    icon: BadgeCheck,
    text: "Admin-verified charitable organizations",
  },
  {
    icon: Sparkles,
    text: "Explainable matching with donor control",
  },
  {
    icon: ShieldCheck,
    text: "Privacy-first coordinates & EXIF removal",
  },
];

export function useAuthMotion() {
  const motionReduced = useReducedMotion();
  const [mediaReduced, setMediaReduced] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [isDesktopPointer, setIsDesktopPointer] = useState(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktopQuery = window.matchMedia(
      "(min-width: 1024px) and (hover: hover)",
    );
    const sync = () => {
      setMediaReduced(reducedQuery.matches);
      setIsDesktopPointer(desktopQuery.matches);
    };
    sync();
    reducedQuery.addEventListener("change", sync);
    desktopQuery.addEventListener("change", sync);
    return () => {
      reducedQuery.removeEventListener("change", sync);
      desktopQuery.removeEventListener("change", sync);
    };
  }, []);

  const reduced = Boolean(motionReduced) || mediaReduced;
  return {
    reduced,
    canInteractive: !reduced && isDesktopPointer,
  };
}

interface AuthShellProps {
  children: ReactNode;
  badgeText?: string;
  contentWidthClass?: string;
}

export function AuthShell({
  children,
  badgeText = "SEVA-AI · The Giving Network",
  contentWidthClass = "max-w-md",
}: AuthShellProps) {
  const { reduced } = useAuthMotion();

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <LazyMotion features={domAnimation} strict>
        {/* Full-bleed split-screen breakout inside AppShell without altering AppShell.tsx */}
        <div className="relative left-1/2 -ml-[50vw] -mt-8 -mb-8 min-h-[calc(100vh-8.5rem)] w-screen overflow-x-clip bg-[#F5F0E5]">
          <div className="grid min-h-[calc(100vh-8.5rem)] lg:grid-cols-12">
            {/* LEFT PANEL: Midnight Forest / Deep Emerald Branded Showcase */}
            <aside className="relative overflow-hidden bg-gradient-to-br from-[#071E1A] via-[#092C25] to-[#0B4035] px-5 py-8 text-[#F5F0E5] sm:px-8 sm:py-10 lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:px-10 lg:py-12 xl:px-14">
              <div
                aria-hidden="true"
                className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-40"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden sm:block"
              >
                <div className="seva-ambient-blob absolute -left-20 -top-20 h-72 w-72 rounded-full bg-[#16A085]/20 blur-3xl" />
                <div className="seva-ambient-blob-alt absolute -bottom-16 right-0 h-64 w-64 rounded-full bg-[#F1B84B]/12 blur-3xl" />
              </div>

              <div className="relative z-10 flex flex-col gap-6">
                <m.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
                  className="flex items-center justify-between gap-3"
                >
                  <Link
                    to="/"
                    className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full border border-[#B9E4D5]/20 bg-[#102D27]/90 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#F5F0E5] transition-colors hover:border-[#F1B84B]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B]"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16A085]/25 text-[#F1B84B]">
                      <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span>{badgeText}</span>
                  </Link>

                  <Link
                    to="/"
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-[#B9E4D5] transition-colors hover:text-[#F1B84B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B] lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Home
                  </Link>
                </m.div>

                <m.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.06,
                    ease: EASE_OUT_EXPO,
                  }}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F1B84B]">
                    Community donation matching
                  </p>
                  <h2 className="mt-2 text-2xl font-bold leading-tight tracking-tight text-[#F5F0E5] sm:text-3xl lg:text-[2.15rem]">
                    Every shared item meets a{" "}
                    <span className="text-[#B9E4D5]">verified need.</span>
                  </h2>
                  <m.p
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.12,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="mt-3 max-w-md text-sm leading-relaxed text-[#D2D8D2]"
                  >
                    Connect surplus essentials with vetted ashrams, NGOs, and
                    charitable trusts through transparent matching and
                    scheduled pickup.
                  </m.p>
                </m.div>

                {/* Human-centered dot-matrix artwork on tablet & desktop */}
                <m.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    duration: 0.55,
                    delay: 0.14,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="hidden h-44 overflow-hidden rounded-2xl border border-[#B9E4D5]/15 bg-[#071E1A]/75 p-2 shadow-inner sm:block lg:h-52"
                >
                  <DotMatrixHands variant="hero" reduced={reduced} />
                </m.div>
              </div>

              {/* Three concise trust highlights */}
              <m.ul
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.45,
                  delay: 0.2,
                  ease: EASE_OUT_EXPO,
                }}
                className="relative z-10 mt-6 grid gap-2.5 border-t border-[#B9E4D5]/15 pt-5 text-xs text-[#D2D8D2] sm:grid-cols-3 lg:mt-8 lg:grid-cols-1 lg:gap-3"
              >
                {TRUST_HIGHLIGHTS.map((item) => (
                  <li key={item.text} className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#102D27] text-[#16A085] ring-1 ring-[#16A085]/30">
                      <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span>{item.text}</span>
                  </li>
                ))}
              </m.ul>
            </aside>

            {/* RIGHT PANEL: Warm Ivory Form Workspace */}
            <div className="relative flex flex-col justify-center bg-[#F5F0E5] px-4 py-8 text-[#071E1A] sm:px-8 sm:py-12 lg:col-span-7 lg:px-12">
              <div
                aria-hidden="true"
                className="seva-dot-grid-ivory pointer-events-none absolute inset-0 opacity-45"
              />
              <div className={`relative z-10 mx-auto w-full ${contentWidthClass}`}>
                {children}
              </div>
            </div>
          </div>
        </div>
      </LazyMotion>
    </MotionConfig>
  );
}
