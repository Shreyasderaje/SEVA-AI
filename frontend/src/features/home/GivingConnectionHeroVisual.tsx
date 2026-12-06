import {
  BadgeCheck,
  CheckCircle2,
  Package,
  RotateCcw,
  ShieldCheck,
  Shirt,
  Sparkles,
  Truck,
  Utensils,
  Wheat,
} from "lucide-react";
import { useMotionValue, useSpring, useTransform } from "motion/react";
import { div, path, span } from "motion/react-m";
import { useEffect, useRef, useState } from "react";

import { DotMatrixHands } from "./DotMatrixHands";

const m = { div, path, span };

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
const SPRING_BADGE = { type: "spring", stiffness: 360, damping: 24 } as const;

type HeroStage = 1 | 2 | 3 | 4 | 5;

const STAGE_LABELS: Record<HeroStage, string> = {
  1: "Stage 1 / 5 · Item listed",
  2: "Stage 2 / 5 · Category scan",
  3: "Stage 3 / 5 · Reaching NGOs",
  4: "Stage 4 / 5 · Match ranked",
  5: "Stage 5 / 5 · Pickup ready",
};

const ORBIT_OBJECTS = [
  {
    icon: Shirt,
    label: "Clothes",
    posClass: "left-6 -top-4 hidden xl:flex",
    delayClass: "",
    tint: "border-[#16A085]/45 bg-[#071E1A]/95 text-[#B9E4D5]",
  },
  {
    icon: Wheat,
    label: "Grains",
    posClass: "right-8 -top-4 hidden xl:flex",
    delayClass: "[animation-delay:-1.8s]",
    tint: "border-[#F1B84B]/45 bg-[#071E1A]/95 text-[#F1B84B]",
  },
  {
    icon: Package,
    label: "Packaged food",
    posClass: "left-8 -bottom-4 hidden xl:flex",
    delayClass: "[animation-delay:-3.2s]",
    tint: "border-[#B9E4D5]/30 bg-[#071E1A]/95 text-[#F5F0E5]",
  },
  {
    icon: Utensils,
    label: "Utensils",
    posClass: "right-6 -bottom-4 hidden xl:flex",
    delayClass: "[animation-delay:-4.5s]",
    tint: "border-[#16A085]/45 bg-[#071E1A]/95 text-[#B9E4D5]",
  },
];

interface GivingConnectionHeroVisualProps {
  reduced: boolean;
  canInteractiveTilt: boolean;
}

export function GivingConnectionHeroVisual({
  reduced,
  canInteractiveTilt,
}: GivingConnectionHeroVisualProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasEntered, setHasEntered] = useState(reduced);
  const [stage, setStage] = useState<HeroStage>(reduced ? 5 : 1);
  const [runId, setRunId] = useState(0);

  // Smooth cursor-responsive 3D tilt via MotionValues (no React re-renders on pointermove).
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 140, damping: 20 });
  const smoothY = useSpring(pointerY, { stiffness: 140, damping: 20 });
  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-4, 4]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [3.5, -3.5]);
  const orbitShiftX = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const orbitShiftY = useTransform(smoothY, [-0.5, 0.5], [-8, 8]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setHasEntered(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced) {
      setStage(5);
      return;
    }
    if (!hasEntered) return;

    setStage(1);
    const t2 = window.setTimeout(() => setStage(2), 1400);
    const t3 = window.setTimeout(() => setStage(3), 2900);
    const t4 = window.setTimeout(() => setStage(4), 4300);
    const t5 = window.setTimeout(() => setStage(5), 5700);
    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
    };
  }, [reduced, hasEntered, runId]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canInteractiveTilt || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointerX.set((event.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((event.clientY - rect.top) / rect.height - 0.5);
  };

  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ perspective: "1000px" }}
      className="relative xl:py-5"
    >
      {/* Atmospheric layered emerald + subtle amber glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 -z-20 rounded-[2rem] bg-gradient-to-tr from-[#16A085]/25 via-[#0B4035]/20 to-[#F1B84B]/15 blur-2xl"
      />

      {/* Orbiting 3D-layered donation items around the central hub (xl desktop) */}
      <m.div
        aria-hidden="true"
        style={
          canInteractiveTilt ? { x: orbitShiftX, y: orbitShiftY } : undefined
        }
        className="pointer-events-none absolute inset-0 z-20"
      >
        {ORBIT_OBJECTS.map((obj) => (
          <div
            key={obj.label}
            className={`seva-float-slow absolute items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg backdrop-blur-sm ${obj.posClass} ${obj.delayClass} ${obj.tint}`}
          >
            <obj.icon className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">{obj.label}</span>
          </div>
        ))}
      </m.div>

      {/* Signature Framed Stage */}
      <m.div
        key={runId}
        style={canInteractiveTilt ? { rotateX, rotateY } : undefined}
        initial={
          reduced
            ? { opacity: 1 }
            : {
                opacity: 0,
                clipPath: "inset(8% 0% 10% 0% round 1.5rem)",
                scale: 0.97,
              }
        }
        animate={
          reduced
            ? { opacity: 1 }
            : {
                opacity: 1,
                clipPath: "inset(0% 0% 0% 0% round 1.5rem)",
                scale: 1,
              }
        }
        transition={{ duration: 0.75, delay: 0.15, ease: EASE_OUT_EXPO }}
        className="relative overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-gradient-to-br from-[#0B4035]/95 via-[#102D27] to-[#071E1A] p-4 shadow-2xl sm:p-6"
      >
        {/* Kindred-inspired dot-matrix hands ambient backdrop inside stage */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-10 h-56 opacity-45 sm:h-64"
        >
          <DotMatrixHands variant="hero" reduced={reduced} />
        </div>

        <div className="relative z-10">
          {/* Header with explicit Illustrative Matching Preview label */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B9E4D5]/15 pb-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-[#F5F0E5]">
                  The Giving Connection
                </span>
                <span className="shrink-0 whitespace-nowrap rounded-full border border-[#F1B84B]/40 bg-[#F1B84B]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#F1B84B]">
                  Illustrative matching preview
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#D2D8D2]/85">
                Sample matching sequence — donor always confirms category
              </p>
            </div>

            <span className="shrink-0 whitespace-nowrap rounded-full border border-[#16A085]/45 bg-[#16A085]/15 px-2.5 py-1 text-[11px] font-medium text-[#B9E4D5]">
              {STAGE_LABELS[stage]}
            </span>
          </div>

          {/* 5-Stage progress pills */}
          <div aria-hidden="true" className="mt-3 grid grid-cols-5 gap-1">
            {(
              [
                [1, "1. Item"],
                [2, "2. Scan"],
                [3, "3. Route"],
                [4, "4. Match"],
                [5, "5. Pickup"],
              ] as const
            ).map(([num, label]) => (
              <div
                key={num}
                className={`rounded-md px-1.5 py-1 text-center text-[10px] font-medium transition-colors duration-300 ${
                  stage >= num
                    ? num === 5
                      ? "bg-[#F1B84B]/20 text-[#F1B84B] ring-1 ring-[#F1B84B]/40"
                      : "bg-[#16A085]/25 text-[#B9E4D5] ring-1 ring-[#16A085]/40"
                    : "bg-[#071E1A]/60 text-[#D2D8D2]/50"
                }`}
              >
                {label}
              </div>
            ))}
          </div>

          {/* Stage 1 & 2: Donation item + light sweep + AI suggestion vs donor confirmed */}
          <m.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.2, ease: EASE_OUT_EXPO }}
            className="relative mt-4 overflow-hidden rounded-2xl border border-[#B9E4D5]/20 bg-[#071E1A]/85 p-4 backdrop-blur-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#16A085]/40 bg-[#0B4035] text-[#B9E4D5]">
                  <Shirt className="h-6 w-6" aria-hidden="true" />
                  {stage === 2 && !reduced && (
                    <div
                      aria-hidden="true"
                      className="seva-scan-beam pointer-events-none absolute inset-x-0 top-0 h-2 bg-gradient-to-b from-transparent via-[#F1B84B]/80 to-transparent"
                    />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F5F0E5]">
                    Winter jackets
                  </p>
                  <p className="text-xs text-[#D2D8D2]">
                    5 pieces · Green Park area
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-300 ${
                  stage >= 2
                    ? "border-[#16A085]/50 bg-[#16A085]/20 text-[#B9E4D5]"
                    : "border-[#B9E4D5]/15 bg-[#102D27] text-[#D2D8D2]/80"
                }`}
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Donor confirmed: Clothing
              </span>
            </div>

            <m.div
              initial={false}
              animate={{
                opacity: stage >= 2 ? 1 : 0.45,
                y: stage >= 2 ? 0 : 4,
              }}
              transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
              className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#B9E4D5]/10 pt-2.5 text-[11px]"
            >
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F1B84B]/30 bg-[#F1B84B]/12 px-2 py-0.5 font-medium text-[#F1B84B]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {stage >= 2
                  ? "AI suggestion: Clothing (from photo)"
                  : "Scanning primary photo…"}
              </span>
              <span className="inline-flex items-center gap-1 text-[#D2D8D2]/85">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#16A085]"
                  aria-hidden="true"
                />
                EXIF stripped
              </span>
            </m.div>
          </m.div>

          {/* Stage 3: Animated SVG connection line to verified organizations */}
          <div aria-hidden="true" className="flex justify-center py-1">
            <svg
              viewBox="0 0 180 34"
              className="h-8 w-44 overflow-visible"
              fill="none"
            >
              <path
                d="M 90 0 L 90 15 L 40 32 M 90 15 L 140 32"
                stroke="rgba(185, 228, 213, 0.22)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <m.path
                d="M 90 0 L 90 15 L 40 32"
                stroke="#16A085"
                strokeWidth="2.25"
                strokeLinecap="round"
                initial={{ pathLength: reduced ? 1 : 0 }}
                animate={{ pathLength: stage >= 3 ? 1 : 0 }}
                transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
              />
              <m.path
                d="M 90 15 L 140 32"
                stroke="#F1B84B"
                strokeOpacity="0.65"
                strokeWidth="1.75"
                strokeLinecap="round"
                initial={{ pathLength: reduced ? 1 : 0 }}
                animate={{ pathLength: stage >= 3 ? 1 : 0 }}
                transition={{ duration: 0.6, delay: 0.14, ease: EASE_OUT_EXPO }}
              />
            </svg>
          </div>

          {/* Stage 4 & 5: Matching organization card + 94% fit + pickup confirmation */}
          <div className="grid gap-3 sm:grid-cols-12">
            <m.div
              initial={false}
              animate={{
                opacity: stage >= 4 ? 1 : 0.4,
                y: stage >= 4 ? 0 : 10,
              }}
              transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              className={`rounded-2xl border p-3.5 transition-colors duration-300 sm:col-span-7 ${
                stage >= 5
                  ? "border-[#F1B84B]/55 bg-[#0B4035]/90 shadow-md shadow-[#F1B84B]/10"
                  : "border-[#16A085]/40 bg-[#0B4035]/65"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-semibold text-[#F5F0E5]">
                      Hope Shelter Ashram
                    </p>
                    {stage >= 4 && (
                      <m.span
                        initial={
                          reduced
                            ? { opacity: 1, scale: 1 }
                            : { opacity: 0, scale: 0.8 }
                        }
                        animate={{ opacity: 1, scale: 1 }}
                        transition={SPRING_BADGE}
                        className="inline-flex items-center gap-1 rounded-full bg-[#16A085] px-2 py-0.5 text-[10px] font-semibold text-[#F5F0E5]"
                      >
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                        Verified
                      </m.span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#D2D8D2]/85">
                    Published need: Winter wear · 2.4 km
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs font-bold text-[#F1B84B]">
                  {stage >= 4 ? "94% fit" : "—"}
                </span>
              </div>

              <div
                aria-hidden="true"
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#071E1A]"
              >
                <m.div
                  initial={false}
                  animate={{ scaleX: stage >= 4 ? 0.94 : 0 }}
                  transition={{ duration: 0.85, ease: EASE_OUT_EXPO }}
                  style={{ transformOrigin: "left" }}
                  className="h-full w-full rounded-full bg-gradient-to-r from-[#16A085] to-[#F1B84B]"
                />
              </div>

              <m.div
                initial={false}
                animate={{ opacity: stage >= 5 ? 1 : 0.4 }}
                transition={{ duration: 0.35 }}
                className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-[#F5F0E5]"
              >
                <Truck
                  className={`h-3.5 w-3.5 ${
                    stage >= 5 ? "text-[#F1B84B]" : "text-[#D2D8D2]/50"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {stage >= 5
                    ? "Pickup confirmed & scheduled"
                    : "Awaiting organization acceptance"}
                </span>
              </m.div>
            </m.div>

            <m.div
              initial={false}
              animate={{
                opacity: stage >= 4 ? 0.92 : 0.35,
                y: stage >= 4 ? 0 : 10,
              }}
              transition={{ duration: 0.45, delay: 0.12, ease: EASE_OUT_EXPO }}
              className="flex flex-col justify-between rounded-2xl border border-[#B9E4D5]/15 bg-[#071E1A]/75 p-3.5 sm:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F5F0E5]">
                    Seva Care Trust
                  </p>
                  <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-[#B9E4D5]">
                    {stage >= 4 ? "81% fit" : "—"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#D2D8D2]/75">
                  Winter relief · 4.1 km
                </p>
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#102D27]"
              >
                <m.div
                  initial={false}
                  animate={{ scaleX: stage >= 4 ? 0.81 : 0 }}
                  transition={{
                    duration: 0.75,
                    delay: 0.14,
                    ease: EASE_OUT_EXPO,
                  }}
                  style={{ transformOrigin: "left" }}
                  className="h-full w-full rounded-full bg-[#16A085]/70"
                />
              </div>
              <p className="mt-2 text-[10px] text-[#D2D8D2]/70">
                Explainable fallback match
              </p>
            </m.div>
          </div>

          {/* Footer note & Replay control */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#B9E4D5]/15 pt-2.5 text-[11px] text-[#D2D8D2]/75">
            <span>
              Illustrative sample — live offers use verified organization needs.
            </span>
            {stage === 5 && !reduced && (
              <button
                type="button"
                onClick={() => setRunId((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium text-[#F1B84B] transition-colors hover:bg-[#F1B84B]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Replay sequence
              </button>
            )}
          </div>
        </div>
      </m.div>
    </div>
  );
}
