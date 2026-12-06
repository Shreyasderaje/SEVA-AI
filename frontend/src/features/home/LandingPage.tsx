import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  HandHeart,
  Handshake,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
} from "lucide-react";
import {
  LazyMotion,
  MotionConfig,
  domAnimation,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { div, li, p, path, span, ul } from "motion/react-m";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { DotMatrixHands } from "./DotMatrixHands";
import { GivingConnectionHeroVisual } from "./GivingConnectionHeroVisual";

const CategoryConstellation = lazy(() => import("./CategoryConstellation"));

const m = { div, li, p, path, span, ul };

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
const SPRING_CARD = { type: "spring", stiffness: 290, damping: 24 } as const;
const SPRING_ICON = { type: "spring", stiffness: 360, damping: 24 } as const;

const HEADLINE_LINE_1 = ["Give", "what", "you", "can."];
const HEADLINE_LINE_2 = ["Reach", "those", "who", "need", "it."];

const WORKFLOW_STEPS = [
  {
    step: "01",
    icon: ClipboardList,
    title: "List your donation",
    body: "Create a donation with photos, quantity, and a pickup area you choose.",
  },
  {
    step: "02",
    icon: Sparkles,
    title: "Get category suggestions",
    body: "AI suggests a category from your primary photo — you always confirm or change it.",
  },
  {
    step: "03",
    icon: Handshake,
    title: "Organizations receive offers",
    body: "A transparent, explainable matching formula ranks verified organizations.",
  },
  {
    step: "04",
    icon: Truck,
    title: "Pickup and completion",
    body: "The accepting organization schedules pickup and records what it received.",
  },
];

const TRUST_GUARANTEES = [
  {
    icon: MapPin,
    title: "Optional pickup coordinates",
    detail: (
      <>
        Pickup coordinates are <strong>optional</strong> and stored only with
        your explicit consent; an approximate area description is enough.
      </>
    ),
  },
  {
    icon: ShieldCheck,
    title: "Metadata stripped on upload",
    detail: (
      <>Photos are re-encoded to remove location metadata before storage.</>
    ),
  },
  {
    icon: Smartphone,
    title: "Direct UPI app payments",
    detail: (
      <>
        Payments (a later milestone) happen in your own UPI app — this site
        never processes payments or stores payment secrets.
      </>
    ),
  },
  {
    icon: BadgeCheck,
    title: "Admin-verified organizations",
    detail: (
      <>
        Every organization is verified by an administrator before it can receive
        offers.
      </>
    ),
  },
];

function useResponsiveMotion() {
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
    canParallax: !reduced && isDesktopPointer,
    canSpringHover: !reduced && isDesktopPointer,
    canInteractiveTilt: !reduced && isDesktopPointer,
  };
}

export function LandingPage() {
  const { user } = useAuth();
  const donateTarget = user?.role === "donor" ? "/donations/new" : "/register";
  const { reduced, canParallax, canSpringHover, canInteractiveTilt } =
    useResponsiveMotion();

  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroBgY = useTransform(heroProgress, [0, 1], [0, 40]);

  const workflowRef = useRef<HTMLElement>(null);
  const { scrollYProgress: workflowProgress } = useScroll({
    target: workflowRef,
    offset: ["start 90%", "center 52%"],
  });
  const workflowLineLength = useTransform(workflowProgress, [0, 1], [0, 1]);
  const [workflowActivated, setWorkflowActivated] = useState(false);

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <LazyMotion features={domAnimation} strict>
        {/* Full-bleed breakout inside AppShell without modifying AppShell.tsx */}
        <div className="relative left-1/2 -ml-[50vw] -mt-8 -mb-8 w-screen overflow-x-clip">
          {/* ==============================================================
              SECTION 1 — CINEMATIC HERO (Midnight Forest -> Deep Emerald)
          =============================================================== */}
          <section
            ref={heroRef}
            className="relative overflow-hidden bg-gradient-to-b from-[#071E1A] via-[#092C25] to-[#0B4035] pb-16 pt-12 text-[#F5F0E5] sm:pb-24 sm:pt-16 lg:min-h-[calc(100vh-4rem)] lg:py-20"
          >
            {/* Atmospheric lighting & subtle dot grid */}
            <div
              aria-hidden="true"
              className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-45"
            />
            <m.div
              aria-hidden="true"
              style={canParallax ? { y: heroBgY } : undefined}
              className="pointer-events-none absolute inset-0"
            >
              <div className="seva-ambient-blob absolute -left-24 -top-24 h-[28rem] w-[28rem] rounded-full bg-[#16A085]/20 blur-3xl" />
              <div className="seva-ambient-blob-alt absolute right-0 top-1/4 h-[26rem] w-[26rem] rounded-full bg-[#F1B84B]/10 blur-3xl" />
            </m.div>

            <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
              <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
                {/* LEFT COLUMN: Identity, Headline, Copy, CTAs, Trust */}
                <div className="lg:col-span-5">
                  <m.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                    className="inline-flex items-center gap-2.5 rounded-full border border-[#B9E4D5]/20 bg-[#102D27]/90 px-3.5 py-1.5"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16A085]/25 text-[#F1B84B]">
                      <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold tracking-wide text-[#F5F0E5]">
                      SEVA-AI · The Giving Network
                    </span>
                  </m.div>

                  <m.p
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.06,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#B9E4D5]"
                  >
                    Donations, connected with care
                  </m.p>

                  <h1
                    aria-label="Give what you can. Reach those who need it."
                    className="mt-3 text-4xl font-bold leading-[1.08] tracking-tight text-[#F5F0E5] sm:text-5xl lg:text-[3.25rem]"
                  >
                    <span aria-hidden="true" className="block">
                      {HEADLINE_LINE_1.map((word, index) => (
                        <m.span
                          key={word}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.45,
                            delay: 0.1 + index * 0.045,
                            ease: EASE_OUT_EXPO,
                          }}
                          className="mr-[0.25em] inline-block"
                        >
                          {word}
                        </m.span>
                      ))}
                    </span>
                    <span
                      aria-hidden="true"
                      className="mt-1 block text-[#B9E4D5]"
                    >
                      {HEADLINE_LINE_2.map((word, index) => (
                        <m.span
                          key={word}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.45,
                            delay:
                              0.1 +
                              (HEADLINE_LINE_1.length + index) * 0.045,
                            ease: EASE_OUT_EXPO,
                          }}
                          className={`mr-[0.25em] inline-block ${
                            word === "need" || word === "it."
                              ? "text-[#F1B84B]"
                              : ""
                          }`}
                        >
                          {word}
                        </m.span>
                      ))}
                    </span>
                  </h1>

                  <m.p
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.5,
                      delay: 0.34,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="mt-5 text-base leading-relaxed text-[#D2D8D2] sm:text-lg"
                  >
                    SEVA-AI connects public donors with verified ashrams, NGOs,
                    and charitable organizations. List items you no longer need;
                    verified organizations publish what they currently need. A
                    transparent matching engine brings the two together.
                  </m.p>

                  <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <m.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.45,
                        delay: 0.42,
                        ease: EASE_OUT_EXPO,
                      }}
                      whileHover={canSpringHover ? { y: -2 } : undefined}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Button
                        asChild
                        size="lg"
                        className="group relative w-full overflow-hidden bg-[#F1B84B] font-semibold text-[#071E1A] shadow-lg shadow-[#071E1A]/40 hover:bg-[#f5c76d] focus-visible:ring-[#F1B84B] sm:w-auto"
                      >
                        <Link to={donateTarget}>
                          <span
                            aria-hidden="true"
                            className="seva-cta-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                          />
                          <span className="relative flex items-center gap-2">
                            Donate items
                            <ArrowRight
                              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </span>
                        </Link>
                      </Button>
                    </m.div>

                    <m.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.45,
                        delay: 0.5,
                        ease: EASE_OUT_EXPO,
                      }}
                      whileHover={canSpringHover ? { y: -2 } : undefined}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Button
                        asChild
                        size="lg"
                        variant="outline"
                        className="w-full border-[#B9E4D5]/30 bg-[#102D27]/80 text-[#F5F0E5] hover:border-[#B9E4D5]/60 hover:bg-[#102D27] hover:text-[#F5F0E5] focus-visible:ring-[#B9E4D5] sm:w-auto"
                      >
                        <Link to="/organizations">Find organizations</Link>
                      </Button>
                    </m.div>
                  </div>

                  <m.ul
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: 0.58,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#B9E4D5]/15 pt-4 text-xs text-[#D2D8D2]"
                  >
                    <li className="inline-flex items-center gap-1.5">
                      <BadgeCheck
                        className="h-3.5 w-3.5 text-[#16A085]"
                        aria-hidden="true"
                      />
                      Verified organizations
                    </li>
                    <li className="inline-flex items-center gap-1.5">
                      <Sparkles
                        className="h-3.5 w-3.5 text-[#F1B84B]"
                        aria-hidden="true"
                      />
                      Explainable matching
                    </li>
                    <li className="inline-flex items-center gap-1.5">
                      <Truck
                        className="h-3.5 w-3.5 text-[#B9E4D5]"
                        aria-hidden="true"
                      />
                      Convenient pickup
                    </li>
                  </m.ul>

                  <p className="mt-2.5 text-xs text-[#D2D8D2]/75">
                    Browse the verified organization directory — no account
                    needed.
                  </p>
                </div>

                {/* RIGHT COLUMN: Signature Visual ("The Giving Connection") */}
                <div className="lg:col-span-7">
                  <GivingConnectionHeroVisual
                    reduced={reduced}
                    canInteractiveTilt={canInteractiveTilt}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* ==============================================================
              SECTION 2 — IMPACT / GIVING PHILOSOPHY (Warm Ivory Transition)
          =============================================================== */}
          <section
            aria-labelledby="giving-philosophy"
            className="relative overflow-hidden bg-[#F5F0E5] py-16 text-[#071E1A] sm:py-24"
          >
            <div
              aria-hidden="true"
              className="seva-dot-grid-ivory pointer-events-none absolute inset-0 opacity-60"
            />
            <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
              <div className="grid items-center gap-8 lg:grid-cols-12">
                <m.div
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                  className="lg:col-span-9"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0B4035]">
                    Why the network exists
                  </p>
                  <h2
                    id="giving-philosophy"
                    className="mt-3 text-3xl font-bold leading-tight tracking-tight text-[#071E1A] sm:text-4xl lg:text-[2.75rem]"
                  >
                    Every useful item can become someone&apos;s next
                    opportunity.
                  </h2>

                  {/* Amber-to-emerald gradient light sweep */}
                  <div
                    aria-hidden="true"
                    className="mt-6 h-1 w-full max-w-md overflow-hidden rounded-full bg-[#0B4035]/10"
                  >
                    <m.div
                      initial={{ scaleX: reduced ? 1 : 0 }}
                      whileInView={{ scaleX: 1 }}
                      viewport={{ once: true, amount: "some" }}
                      transition={{ duration: 0.9, ease: EASE_OUT_EXPO }}
                      style={{ transformOrigin: "left" }}
                      className="h-full w-full rounded-full bg-gradient-to-r from-[#F1B84B] via-[#16A085] to-[#0B4035]"
                    />
                  </div>

                  <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#0B4035]/85 sm:text-lg">
                    Instead of guessing where surplus items belong, donors
                    describe what they have and verified charitable organizations
                    publish what they actively need — connected transparently.
                  </p>
                </m.div>

                {/* Small bespoke human-centered line illustration */}
                <m.div
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0.92 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
                  className="flex justify-start lg:col-span-3 lg:justify-end"
                >
                  <svg
                    viewBox="0 0 180 140"
                    className="h-32 w-44"
                    fill="none"
                  >
                    <circle
                      cx="90"
                      cy="70"
                      r="56"
                      stroke="#0B4035"
                      strokeOpacity="0.14"
                      strokeDasharray="4 5"
                    />
                    <m.path
                      d="M 28 92 C 55 88, 65 56, 90 56 C 115 56, 125 88, 152 92"
                      stroke="#16A085"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      initial={{ pathLength: reduced ? 1 : 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={{ once: true, amount: "some" }}
                      transition={{ duration: 0.85, ease: EASE_OUT_EXPO }}
                    />
                    <circle cx="28" cy="92" r="5" fill="#0B4035" />
                    <circle cx="152" cy="92" r="5" fill="#F1B84B" />
                    <rect
                      x="74"
                      y="40"
                      width="32"
                      height="32"
                      rx="9"
                      fill="#071E1A"
                    />
                    <path
                      d="M 90 61 C 85 57.5, 82 54.5, 82 51.5 C 82 49.3, 83.8 47.6, 86 47.6 C 87.5 47.6, 88.9 48.5, 90 49.9 C 91.1 48.5, 92.5 47.6, 94 47.6 C 96.2 47.6, 98 49.3, 98 51.5 C 98 54.5, 95 57.5, 90 61 Z"
                      fill="#F1B84B"
                    />
                  </svg>
                </m.div>
              </div>
            </div>
          </section>

          {/* ==============================================================
              SECTION 3 — HOW SEVA-AI WORKS (Connected Journey)
          =============================================================== */}
          <section
            ref={workflowRef}
            aria-labelledby="how-it-works"
            className="relative bg-[#071E1A] py-16 text-[#F5F0E5] sm:py-24"
          >
            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
              <m.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                onViewportEnter={() => setWorkflowActivated(true)}
                transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
                className="mx-auto max-w-2xl text-center"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#16A085]">
                  Connected donation journey
                </p>
                <h2
                  id="how-it-works"
                  className="mt-2 text-3xl font-bold tracking-tight text-[#F5F0E5] sm:text-4xl"
                >
                  How it works
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#D2D8D2] sm:text-base">
                  Four structured stages from listing spare essentials to
                  verified organization pickup.
                </p>
              </m.div>

              <div className="relative mt-12">
                {/* Desktop: Full-width horizontal SVG connector */}
                <div
                  aria-hidden="true"
                  className="relative mb-6 hidden h-10 lg:block"
                >
                  <svg
                    viewBox="0 0 900 40"
                    fill="none"
                    preserveAspectRatio="none"
                    className="absolute left-[12.5%] right-[12.5%] top-0 h-10 w-[75%]"
                  >
                    <path
                      d="M 0 20 C 110 4, 190 36, 300 20 C 410 4, 490 36, 600 20 C 710 4, 790 36, 900 20"
                      stroke="rgba(185, 228, 213, 0.2)"
                      strokeWidth="2"
                      strokeDasharray="5 5"
                    />
                    <m.path
                      d="M 0 20 C 110 4, 190 36, 300 20 C 410 4, 490 36, 600 20 C 710 4, 790 36, 900 20"
                      stroke="url(#sevaWorkflowGrad)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      style={{
                        pathLength: reduced ? 1 : workflowLineLength,
                      }}
                    />
                    <defs>
                      <linearGradient
                        id="sevaWorkflowGrad"
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="0%"
                      >
                        <stop offset="0%" stopColor="#16A085" />
                        <stop offset="65%" stopColor="#B9E4D5" />
                        <stop offset="100%" stopColor="#F1B84B" />
                      </linearGradient>
                    </defs>
                  </svg>

                  <div className="grid grid-cols-4 gap-5">
                    {WORKFLOW_STEPS.map((item, index) => (
                      <div
                        key={item.step}
                        className="flex h-10 items-center justify-center"
                      >
                        <m.span
                          initial={{ scale: 0.85, opacity: 0.6 }}
                          whileInView={{ scale: 1, opacity: 1 }}
                          viewport={{ once: true, amount: "some" }}
                          transition={{
                            ...SPRING_ICON,
                            delay: 0.08 + index * 0.08,
                          }}
                          className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold transition-colors duration-300 ${
                            workflowActivated || reduced
                              ? index === 3
                                ? "border-[#F1B84B] bg-[#F1B84B] text-[#071E1A]"
                                : "border-[#16A085] bg-[#16A085] text-[#F5F0E5]"
                              : "border-[#B9E4D5]/30 bg-[#102D27] text-[#B9E4D5]"
                          }`}
                        >
                          {item.step}
                        </m.span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mobile (<640px): Vertical Connected Timeline */}
                <div className="relative sm:hidden">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 8 420"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute bottom-10 left-3.5 top-6 w-2"
                    fill="none"
                  >
                    <path
                      d="M 4 0 L 4 420"
                      stroke="rgba(185, 228, 213, 0.22)"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                    <m.path
                      d="M 4 0 L 4 420"
                      stroke="#16A085"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      style={{
                        pathLength: reduced ? 1 : workflowLineLength,
                      }}
                    />
                  </svg>
                  <div className="flex flex-col gap-4 pl-10">
                    {WORKFLOW_STEPS.map((item, index) => (
                      <m.div
                        key={item.step}
                        initial={{ opacity: 0, x: 12 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true, amount: "some" }}
                        transition={{
                          duration: 0.42,
                          delay: index * 0.06,
                          ease: EASE_OUT_EXPO,
                        }}
                        className="relative"
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute -left-10 top-5 flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold ${
                            index === 3
                              ? "border-[#F1B84B] bg-[#F1B84B] text-[#071E1A]"
                              : "border-[#16A085] bg-[#16A085] text-[#F5F0E5]"
                          }`}
                        >
                          {item.step}
                        </span>
                        <div className="rounded-2xl border border-[#B9E4D5]/15 bg-[#102D27] p-5">
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B4035] text-[#B9E4D5]">
                              <item.icon
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            </span>
                            <h3 className="font-semibold text-[#F5F0E5]">
                              {item.step} — {item.title}
                            </h3>
                          </div>
                          <p className="mt-2.5 text-sm leading-relaxed text-[#D2D8D2]">
                            {item.body}
                          </p>
                        </div>
                      </m.div>
                    ))}
                  </div>
                </div>

                {/* Tablet (2-col) & Desktop (4-col) Steps */}
                <div className="hidden gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-4">
                  {WORKFLOW_STEPS.map((item, index) => (
                    <m.div
                      key={item.step}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: "some" }}
                      transition={{
                        duration: 0.48,
                        delay: index * 0.08,
                        ease: EASE_OUT_EXPO,
                      }}
                      whileHover={canSpringHover ? { y: -6 } : undefined}
                      className={`group flex h-full flex-col justify-between rounded-2xl border p-6 transition-colors duration-300 ${
                        workflowActivated || reduced
                          ? "border-[#16A085]/35 bg-[#102D27]/95"
                          : "border-[#B9E4D5]/15 bg-[#102D27]/70"
                      } hover:border-[#F1B84B]/45`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <m.div
                            initial={{ scale: 0.84, rotate: -6, opacity: 0 }}
                            whileInView={{ scale: 1, rotate: 0, opacity: 1 }}
                            viewport={{ once: true, amount: "some" }}
                            transition={{
                              ...SPRING_ICON,
                              delay: 0.08 + index * 0.08,
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B4035] text-[#B9E4D5] ring-1 ring-[#16A085]/30 transition-all duration-300 group-hover:scale-105 group-hover:bg-[#16A085] group-hover:text-[#F5F0E5]"
                          >
                            <item.icon
                              className="h-5 w-5 transition-transform duration-300 group-hover:-rotate-3"
                              aria-hidden="true"
                            />
                          </m.div>
                          <span className="text-2xl font-bold tracking-tight text-[#B9E4D5]/30 transition-colors group-hover:text-[#F1B84B]/70">
                            {item.step}
                          </span>
                        </div>

                        <h3 className="mt-5 text-base font-semibold tracking-tight text-[#F5F0E5]">
                          {item.step} — {item.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#D2D8D2]">
                          {item.body}
                        </p>
                      </div>

                      <div
                        aria-hidden="true"
                        className="mt-5 h-0.5 w-10 rounded-full bg-[#16A085]/50 transition-all duration-300 group-hover:w-16 group-hover:bg-[#F1B84B]"
                      />
                    </m.div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ==============================================================
              SECTION 4 — DONATION CATEGORY CONSTELLATION (Warm Ivory)
          =============================================================== */}
          <section
            aria-labelledby="categories"
            className="bg-[#F5F0E5] py-16 text-[#071E1A] sm:py-24"
          >
            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
              <m.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
                className="mx-auto max-w-2xl text-center"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0B4035]">
                  Supported essentials
                </p>
                <h2
                  id="categories"
                  className="mt-2 text-3xl font-bold tracking-tight text-[#071E1A] sm:text-4xl"
                >
                  Accepted donation categories
                </h2>
                <p className="mt-3 text-sm text-[#0B4035]/80 sm:text-base">
                  Five practical categories aligned with verified organization
                  needs.
                </p>
              </m.div>

              <Suspense
                fallback={
                  <div className="mt-10 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                    {[
                      "Clothing",
                      "Grains & Rice",
                      "Packaged Food",
                      "Utensils",
                      "Other essentials",
                    ].map((label) => (
                      <div
                        key={label}
                        className="rounded-2xl border border-[#0B4035]/15 bg-white/85 p-4 text-center text-sm font-semibold text-[#071E1A]"
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                }
              >
                <CategoryConstellation canSpringHover={canSpringHover} />
              </Suspense>
            </div>
          </section>

          {/* ==============================================================
              SECTION 5 — HUMAN CONNECTION (Kindred-Inspired Artwork)
          =============================================================== */}
          <section
            aria-labelledby="human-connection"
            className="relative overflow-hidden bg-gradient-to-b from-[#071E1A] to-[#0B4035] py-16 text-[#F5F0E5] sm:py-24"
          >
            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
              <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
                <m.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
                  className="lg:col-span-7"
                >
                  <div className="relative h-64 overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-[#071E1A]/90 p-3 shadow-2xl sm:h-80 lg:h-96">
                    <DotMatrixHands
                      variant="story"
                      reduced={reduced}
                      ariaLabel="Dot-matrix illustration of two stylized human hands reaching together into connection"
                    />
                  </div>
                </m.div>

                <m.div
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                  className="lg:col-span-5"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F1B84B]">
                    Human-centered matching
                  </p>
                  <h2
                    id="human-connection"
                    className="mt-3 text-3xl font-bold tracking-tight text-[#F5F0E5] sm:text-4xl"
                  >
                    Giving brings us closer.
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-[#D2D8D2]">
                    Behind every listed donation is someone willing to share, and
                    behind every verified organization is a community team
                    serving real households.
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[#B9E4D5]/85">
                    SEVA-AI keeps donors in control of categories and location
                    consent while giving organizations transparent, explainable
                    donation offers they can accept and schedule with dignity.
                  </p>
                </m.div>
              </div>
            </div>
          </section>

          {/* ==============================================================
              SECTION 6 — TRUST AND PRIVACY (Warm Ivory Contrast)
          =============================================================== */}
          <section
            aria-labelledby="trust"
            className="bg-[#F5F0E5] py-16 text-[#071E1A] sm:py-24"
          >
            <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
              <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
                {/* Large Verification / Shield Illustration */}
                <m.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                  className="lg:col-span-5"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#0B4035]">
                    Privacy &amp; verification
                  </p>
                  <h2
                    id="trust"
                    className="mt-2 text-3xl font-bold tracking-tight text-[#071E1A] sm:text-4xl"
                  >
                    Trust and privacy
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#0B4035]/85 sm:text-base">
                    Practical safeguards built directly into how donations,
                    photographs, and organizations are handled.
                  </p>

                  <div className="mt-6 flex items-center gap-5 rounded-3xl border border-[#0B4035]/15 bg-[#071E1A] p-6 text-[#F5F0E5] shadow-lg">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 88 96"
                      className="h-20 w-20 shrink-0"
                      fill="none"
                    >
                      <m.path
                        d="M 44 6 L 78 20 V 46 C 78 68, 63 83, 44 90 C 25 83, 10 68, 10 46 V 20 L 44 6 Z"
                        fill="#0B4035"
                        stroke="#16A085"
                        strokeWidth="2.5"
                        initial={{ pathLength: reduced ? 1 : 0 }}
                        whileInView={{ pathLength: 1 }}
                        viewport={{ once: true, amount: "some" }}
                        transition={{ duration: 0.75, ease: EASE_OUT_EXPO }}
                      />
                      <m.path
                        d="M 30 48 L 40 58 L 60 36"
                        stroke="#F1B84B"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: reduced ? 1 : 0 }}
                        whileInView={{ pathLength: 1 }}
                        viewport={{ once: true, amount: "some" }}
                        transition={{
                          duration: 0.5,
                          delay: 0.3,
                          ease: EASE_OUT_EXPO,
                        }}
                      />
                    </svg>
                    <div>
                      <p className="text-sm font-semibold text-[#F5F0E5]">
                        4 privacy &amp; verification defaults
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#B9E4D5]/85">
                        Explicit coordinate consent, EXIF metadata removal,
                        in-app UPI independence, and admin organization review.
                      </p>
                    </div>
                  </div>
                </m.div>

                {/* 4 Existing Guarantees */}
                <ul className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                  {TRUST_GUARANTEES.map((item, index) => (
                    <m.li
                      key={item.title}
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: "some" }}
                      transition={{
                        duration: 0.45,
                        delay: index * 0.08,
                        ease: EASE_OUT_EXPO,
                      }}
                      whileHover={
                        canSpringHover
                          ? { y: -3, transition: SPRING_CARD }
                          : undefined
                      }
                      className="group flex items-start gap-3.5 rounded-2xl border border-[#0B4035]/15 bg-white/90 p-5 shadow-sm transition-colors duration-200 hover:border-[#16A085]/50"
                    >
                      <m.span
                        initial={{ scale: 0.8, opacity: 0 }}
                        whileInView={{ scale: 1, opacity: 1 }}
                        viewport={{ once: true, amount: "some" }}
                        transition={{
                          ...SPRING_ICON,
                          delay: 0.1 + index * 0.08,
                        }}
                        className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B4035] text-[#B9E4D5] transition-colors duration-200 group-hover:bg-[#16A085] group-hover:text-[#F5F0E5]"
                      >
                        <item.icon className="h-4 w-4" aria-hidden="true" />
                      </m.span>
                      <div className="text-sm leading-relaxed text-[#0B4035]/85">
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-[#071E1A]">
                            {item.title}
                          </p>
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-[#16A085]"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-1">{item.detail}</p>
                      </div>
                    </m.li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* ==============================================================
              SECTION 7 — FINAL CALL TO ACTION (Deep Emerald -> Teal)
          =============================================================== */}
          <section
            aria-labelledby="closing-cta"
            className="relative overflow-hidden bg-gradient-to-br from-[#071E1A] via-[#0B4035] to-[#102D27] py-16 text-[#F5F0E5] sm:py-24"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-72 w-72 rounded-full bg-[#F1B84B]/12 blur-3xl"
            />
            <div className="relative mx-auto w-full max-w-4xl px-4 text-center sm:px-6">
              <m.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
              >
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F1B84B]">
                  Ready when you are
                </p>
                <h2
                  id="closing-cta"
                  className="mt-3 text-3xl font-bold tracking-tight text-[#F5F0E5] sm:text-4xl lg:text-5xl"
                >
                  Have something to give?
                </h2>
                <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#D2D8D2] sm:text-lg">
                  Make your surplus useful. Help verified organizations meet
                  real needs.
                </p>

                <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                  <m.div
                    whileHover={canSpringHover ? { y: -2 } : undefined}
                    whileTap={{ scale: 0.98 }}
                    className="w-full sm:w-auto"
                  >
                    <Button
                      asChild
                      size="lg"
                      className="group relative w-full overflow-hidden bg-[#F1B84B] font-semibold text-[#071E1A] shadow-lg shadow-[#071E1A]/40 hover:bg-[#f5c76d] focus-visible:ring-[#F1B84B] sm:w-auto"
                    >
                      <Link to={donateTarget}>
                        <span
                          aria-hidden="true"
                          className="seva-cta-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                        />
                        <span className="relative flex items-center gap-2">
                          Donate items
                          <ArrowRight
                            className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </Link>
                    </Button>
                  </m.div>

                  <m.div
                    whileHover={canSpringHover ? { y: -2 } : undefined}
                    whileTap={{ scale: 0.98 }}
                    className="w-full sm:w-auto"
                  >
                    <Button
                      asChild
                      size="lg"
                      variant="outline"
                      className="w-full border-[#B9E4D5]/30 bg-[#102D27]/80 text-[#F5F0E5] hover:border-[#B9E4D5]/60 hover:bg-[#102D27] hover:text-[#F5F0E5] focus-visible:ring-[#B9E4D5] sm:w-auto"
                    >
                      <Link to="/organizations">Find organizations</Link>
                    </Button>
                  </m.div>
                </div>
              </m.div>
            </div>
          </section>
        </div>
      </LazyMotion>
    </MotionConfig>
  );
}
