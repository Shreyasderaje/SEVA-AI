import {
  Boxes,
  HandHeart,
  Package,
  Shirt,
  Utensils,
  Wheat,
} from "lucide-react";
import { div } from "motion/react-m";

const m = { div };

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
const SPRING_NODE = { type: "spring", stiffness: 280, damping: 22 } as const;

const CONSTELLATION_ITEMS = [
  {
    icon: Shirt,
    label: "Clothing",
    detail: "Coats, shirts, warm layers",
    posClass: "left-1/2 top-2 -translate-x-1/2",
    floatDelay: "",
    accent: "bg-[#0B4035] text-[#B9E4D5]",
  },
  {
    icon: Wheat,
    label: "Grains & Rice",
    detail: "Dry staples & bulk grains",
    posClass: "right-4 top-20",
    floatDelay: "[animation-delay:-1.3s]",
    accent: "bg-[#16A085] text-[#F5F0E5]",
  },
  {
    icon: Package,
    label: "Packaged Food",
    detail: "Sealed, non-perishable items",
    posClass: "right-10 bottom-4",
    floatDelay: "[animation-delay:-2.7s]",
    accent: "bg-[#F1B84B] text-[#071E1A]",
  },
  {
    icon: Utensils,
    label: "Utensils",
    detail: "Plates, cookware & vessels",
    posClass: "left-10 bottom-4",
    floatDelay: "[animation-delay:-4.1s]",
    accent: "bg-[#0B4035] text-[#F5F0E5]",
  },
  {
    icon: Boxes,
    label: "Other essentials",
    detail: "Blankets & household supplies",
    posClass: "left-4 top-20",
    floatDelay: "[animation-delay:-5.4s]",
    accent: "bg-[#102D27] text-[#B9E4D5]",
  },
];

interface CategoryConstellationProps {
  canSpringHover: boolean;
}

export default function CategoryConstellation({
  canSpringHover,
}: CategoryConstellationProps) {
  return (
    <div>
      {/* Desktop: Folio-inspired spatial orbital arrangement */}
      <div className="relative mx-auto mt-10 hidden h-[27rem] max-w-4xl lg:block">
        {/* Concentric orbital rings & spokes */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 420"
          className="pointer-events-none absolute inset-0 h-full w-full"
          fill="none"
        >
          <circle
            cx="400"
            cy="210"
            r="128"
            stroke="#0B4035"
            strokeOpacity="0.14"
            strokeDasharray="4 6"
          />
          <circle
            cx="400"
            cy="210"
            r="195"
            stroke="#16A085"
            strokeOpacity="0.16"
          />
          <line x1="400" y1="210" x2="400" y2="52" stroke="#0B4035" strokeOpacity="0.14" />
          <line x1="400" y1="210" x2="655" y2="122" stroke="#0B4035" strokeOpacity="0.14" />
          <line x1="400" y1="210" x2="600" y2="352" stroke="#0B4035" strokeOpacity="0.14" />
          <line x1="400" y1="210" x2="200" y2="352" stroke="#0B4035" strokeOpacity="0.14" />
          <line x1="400" y1="210" x2="145" y2="122" stroke="#0B4035" strokeOpacity="0.14" />
        </svg>

        {/* Central SEVA-AI Hub (outer div keeps translate(-50%,-50%) separate from Motion scale) */}
        <div className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <m.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: "some" }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="flex h-44 w-44 flex-col items-center justify-center rounded-full border border-[#0B4035]/20 bg-[#071E1A] p-5 text-center shadow-xl"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#16A085]/20 text-[#F1B84B] ring-1 ring-[#F1B84B]/30">
              <HandHeart className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-sm font-semibold text-[#F5F0E5]">
              SEVA-AI Core
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-[#B9E4D5]/80">
              5 supported donation categories
            </p>
          </m.div>
        </div>

        {/* 5 Spatial Category Nodes (outer div handles positioning/translate) */}
        {CONSTELLATION_ITEMS.map((item, index) => (
          <div key={item.label} className={`absolute z-10 w-56 ${item.posClass}`}>
            <m.div
              initial={{ opacity: 0, scale: 0.92, y: 14 }}
              whileInView={{ opacity: 1, scale: 1, y: 0 }}
              viewport={{ once: true, amount: "some" }}
              transition={{
                duration: 0.48,
                delay: 0.08 + index * 0.07,
                ease: EASE_OUT_EXPO,
              }}
              whileHover={
                canSpringHover ? { y: -5, transition: SPRING_NODE } : undefined
              }
            >
              <div
                className={`seva-float-slow flex items-center gap-3 rounded-2xl border border-[#0B4035]/15 bg-white/90 p-3.5 shadow-md backdrop-blur-sm transition-colors duration-200 hover:border-[#16A085]/50 ${item.floatDelay}`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                >
                  <item.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#071E1A]">
                    {item.label}
                  </p>
                  <p className="text-xs text-[#0B4035]/75">{item.detail}</p>
                </div>
              </div>
            </m.div>
          </div>
        ))}
      </div>

      {/* Tablet & Mobile: Clean compact arrangement */}
      <div className="mt-8 grid gap-3.5 sm:grid-cols-2 lg:hidden">
        {CONSTELLATION_ITEMS.map((item, index) => (
          <m.div
            key={item.label}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: "some" }}
            transition={{
              duration: 0.4,
              delay: index * 0.05,
              ease: EASE_OUT_EXPO,
            }}
            className="flex items-center gap-3.5 rounded-2xl border border-[#0B4035]/15 bg-white/90 p-4 shadow-sm"
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
            >
              <item.icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#071E1A]">
                {item.label}
              </p>
              <p className="text-xs text-[#0B4035]/75">{item.detail}</p>
            </div>
          </m.div>
        ))}
      </div>
    </div>
  );
}
