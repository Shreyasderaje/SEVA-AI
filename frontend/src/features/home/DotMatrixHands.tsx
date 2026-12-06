import { useEffect, useRef } from "react";

interface DotMatrixHandsProps {
  /** Compact density for hero backdrop; full density for Section 5 artwork. */
  variant?: "hero" | "story";
  reduced?: boolean;
  className?: string;
  ariaLabel?: string;
}

function sdCapsule(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom)) : 0;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  return Math.hypot(dx, dy) - r;
}

/**
 * Signed distance to two stylized reaching human hands in normalized [0..1] space.
 * `pose` in [0..1] transitions smoothly from separate reaching hands (0) to
 * fingertips drawing close in connection (1).
 */
function handSilhouetteField(x: number, y: number, pose: number): {
  dist: number;
  bridgeWeight: number;
} {
  const shift = pose * 0.026;

  // Left hand (giving, reaching upward-right)
  const lx = x - shift;
  const ly = y + shift * 0.15;
  const leftDist = Math.min(
    sdCapsule(lx, ly, -0.02, 0.72, 0.21, 0.62, 0.068), // forearm
    sdCapsule(lx, ly, 0.21, 0.62, 0.32, 0.56, 0.066), // palm base
    sdCapsule(lx, ly, 0.26, 0.54, 0.35, 0.43, 0.03), // thumb
    sdCapsule(lx, ly, 0.32, 0.52, 0.455, 0.485, 0.024), // index finger
    sdCapsule(lx, ly, 0.33, 0.56, 0.465, 0.535, 0.023), // middle finger
    sdCapsule(lx, ly, 0.32, 0.6, 0.435, 0.59, 0.021), // ring finger
    sdCapsule(lx, ly, 0.29, 0.635, 0.39, 0.635, 0.019), // pinky
  );

  // Right hand (receiving, reaching downward-left)
  const rx = x + shift;
  const ry = y - shift * 0.15;
  const rightDist = Math.min(
    sdCapsule(rx, ry, 1.02, 0.28, 0.79, 0.38, 0.068), // forearm
    sdCapsule(rx, ry, 0.79, 0.38, 0.68, 0.44, 0.066), // palm base
    sdCapsule(rx, ry, 0.74, 0.46, 0.65, 0.57, 0.03), // thumb
    sdCapsule(rx, ry, 0.68, 0.48, 0.545, 0.515, 0.024), // index finger
    sdCapsule(rx, ry, 0.67, 0.44, 0.535, 0.465, 0.023), // middle finger
    sdCapsule(rx, ry, 0.68, 0.4, 0.565, 0.41, 0.021), // ring finger
    sdCapsule(rx, ry, 0.71, 0.365, 0.61, 0.365, 0.019), // pinky
  );

  const dist = Math.min(leftDist, rightDist);
  const centerDist = Math.hypot(x - 0.5, y - 0.5);
  const bridgeWeight = Math.max(0, 1 - centerDist / 0.22) * (0.45 + 0.55 * pose);

  return { dist, bridgeWeight };
}

export function DotMatrixHands({
  variant = "story",
  reduced = false,
  className = "",
  ariaLabel,
}: DotMatrixHandsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const cols = variant === "story" ? 44 : 34;
    const rows = variant === "story" ? 26 : 20;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let isVisible = true;
    let isHidden = typeof document !== "undefined" && document.hidden;
    const startTime = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (now: number) => {
      if (!ctx || width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      const elapsed = (now - startTime) / 1000;
      const pose = reduced ? 0.92 : 0.5 + 0.5 * Math.sin(elapsed * 0.85 - Math.PI / 2);

      const padX = width * 0.04;
      const padY = height * 0.06;
      const cellW = (width - padX * 2) / (cols - 1);
      const cellH = (height - padY * 2) / (rows - 1);
      const maxDotR = Math.min(cellW, cellH) * 0.39;

      for (let r = 0; r < rows; r++) {
        const ny = r / (rows - 1);
        const offsetX = r % 2 === 1 ? cellW * 0.25 : -cellW * 0.25;
        for (let c = 0; c < cols; c++) {
          const nx = c / (cols - 1);
          const x = padX + c * cellW + offsetX;
          const y = padY + r * cellH;

          const { dist, bridgeWeight } = handSilhouetteField(nx, ny, pose);
          const breathe = reduced
            ? 0
            : Math.sin(elapsed * 1.4 + nx * 4.5 + ny * 3.0) * 0.008;
          const d = dist + breathe;

          if (d < 0.025) {
            // Inside hand or soft halftone edge
            const core = Math.max(0, Math.min(1, (0.025 - d) / 0.055));
            const dotR = maxDotR * (0.34 + 0.66 * core);

            if (bridgeWeight > 0.35 && core > 0.35) {
              // Warm amber luminous spark near connected fingertips
              const alpha = (variant === "hero" ? 0.65 : 0.92) * (0.55 + 0.45 * core);
              ctx.fillStyle = `rgba(241, 184, 75, ${alpha.toFixed(3)})`;
            } else if (core > 0.62) {
              // Warm ivory inner core
              const alpha = (variant === "hero" ? 0.52 : 0.92) * (0.6 + 0.4 * core);
              ctx.fillStyle = `rgba(245, 240, 229, ${alpha.toFixed(3)})`;
            } else {
              // Soft mint / vibrant teal halftone edge
              const alpha = (variant === "hero" ? 0.45 : 0.78) * (0.35 + 0.65 * core);
              ctx.fillStyle = `rgba(22, 160, 133, ${alpha.toFixed(3)})`;
            }
            ctx.beginPath();
            ctx.arc(x, y, dotR, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Subtle ambient background matrix + faint amber bridge dust
            const centerSpark = Math.max(0, 1 - Math.hypot(nx - 0.5, ny - 0.5) / 0.14);
            if (centerSpark > 0.15 && pose > 0.45) {
              const sparkAlpha =
                (variant === "hero" ? 0.32 : 0.55) * centerSpark * pose;
              ctx.fillStyle = `rgba(241, 184, 75, ${sparkAlpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(x, y, maxDotR * (0.28 + 0.36 * centerSpark), 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle =
                variant === "hero"
                  ? "rgba(185, 228, 213, 0.07)"
                  : "rgba(185, 228, 213, 0.1)";
              ctx.beginPath();
              ctx.arc(x, y, maxDotR * 0.18, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    };

    const tick = (now: number) => {
      drawFrame(now);
      if (!reduced && isVisible && !isHidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const startOrStop = () => {
      window.cancelAnimationFrame(rafId);
      drawFrame(performance.now());
      if (!reduced && isVisible && !isHidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    resize();
    startOrStop();

    const handleResize = () => {
      resize();
      drawFrame(performance.now());
    };
    window.addEventListener("resize", handleResize);

    const handleVisibility = () => {
      isHidden = document.hidden;
      startOrStop();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries.some((entry) => entry.isIntersecting);
          startOrStop();
        },
        { threshold: 0.05 },
      );
      observer.observe(canvas);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      observer?.disconnect();
    };
  }, [variant, reduced]);

  return (
    <canvas
      ref={canvasRef}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={`block h-full w-full ${className}`}
    />
  );
}
