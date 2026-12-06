import type { LucideIcon } from "lucide-react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import { div } from "motion/react-m";
import type { ReactNode } from "react";

import { useAuthMotion } from "@/components/layout/AuthShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";

const m = { div };
export const DASHBOARD_EASE = [0.22, 1, 0.36, 1] as const;

export function DashboardMotionRoot({ children }: { children: ReactNode }) {
  const { reduced } = useAuthMotion();
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <LazyMotion features={domAnimation} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}

interface PageHeaderProps {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-4 border-b border-[#0B4035]/10 pb-5",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#16A085]">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[#071E1A] sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#0B4035]/80">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </div>
  );
}

interface MetricCardProps {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: LucideIcon;
  accent?: "emerald" | "teal" | "amber";
  index?: number;
}

const ACCENT_STYLES = {
  emerald: "bg-[#0B4035]/10 text-[#0B4035] ring-[#0B4035]/15",
  teal: "bg-[#16A085]/12 text-[#0B4035] ring-[#16A085]/25",
  amber: "bg-[#F1B84B]/20 text-[#071E1A] ring-[#F1B84B]/35",
} as const;

export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "teal",
  index = 0,
}: MetricCardProps) {
  return (
    <m.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.32,
        delay: index * 0.05,
        ease: DASHBOARD_EASE,
      }}
      className="rounded-2xl border border-[#0B4035]/12 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0B4035]/70">
            {label}
          </p>
          <div className="mt-2 text-3xl font-bold tracking-tight text-[#071E1A]">
            {value}
          </div>
          {hint && (
            <p className="mt-1 text-xs text-[#0B4035]/65">{hint}</p>
          )}
        </div>
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1",
            ACCENT_STYLES[accent],
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </m.div>
  );
}

const STATUS_BADGE_MAP: Record<
  string,
  { variant: "warning" | "success" | "secondary" | "destructive" | "muted"; className?: string }
> = {
  pending: { variant: "warning" },
  pending_verification: { variant: "warning" },
  pending_approval: { variant: "warning" },
  sent: { variant: "warning" },
  paused: { variant: "warning" },
  submitted_unverified: { variant: "warning" },
  offered: {
    variant: "secondary",
    className: "bg-[#16A085]/15 text-[#0B4035] border-[#16A085]/25",
  },
  active: { variant: "success" },
  approved: { variant: "success" },
  accepted: { variant: "success" },
  pickup_scheduled: { variant: "success" },
  picked_up: { variant: "success" },
  verified: { variant: "success" },
  completed: {
    variant: "muted",
    className: "bg-[#071E1A]/10 text-[#071E1A]",
  },
  fulfilled: {
    variant: "muted",
    className: "bg-[#071E1A]/10 text-[#071E1A]",
  },
  closed: { variant: "secondary" },
  none: { variant: "muted" },
  cancelled: { variant: "destructive" },
  declined: { variant: "destructive" },
  rejected: { variant: "destructive" },
  suspended: { variant: "destructive" },
  withdrawn: { variant: "muted" },
  low: { variant: "muted" },
  medium: {
    variant: "secondary",
    className: "bg-[#16A085]/12 text-[#0B4035] border-[#16A085]/25",
  },
  high: { variant: "warning" },
  critical: { variant: "destructive" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const style = STATUS_BADGE_MAP[status] ?? { variant: "secondary" as const };
  return (
    <Badge
      variant={style.variant}
      className={cn("capitalize whitespace-nowrap", style.className, className)}
    >
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3.5"
    >
      <div className="flex items-center gap-2.5 text-sm font-medium text-destructive">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          disabled={retrying}
          className="border-destructive/30 bg-white text-destructive hover:bg-destructive/10"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#0B4035]/20 bg-[#F5F0E5]/45 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B4035]/10 text-[#0B4035]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      {title && (
        <p className="text-base font-semibold text-[#071E1A]">{title}</p>
      )}
      <p className="max-w-md text-sm text-[#0B4035]/75">{description}</p>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl bg-[#0B4035]/10" />
      ))}
    </div>
  );
}
