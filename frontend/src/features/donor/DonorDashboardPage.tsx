/** Donor dashboard: Midnight Forest welcome hero, real DB-backed metrics, recent listings & notifications. */

import {
  ArrowRight,
  Bell,
  HandHeart,
  PackageCheck,
  PackageOpen,
  Plus,
  Truck,
} from "lucide-react";
import { div } from "motion/react-m";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  MetricCard,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { ProtectedImage } from "@/components/dashboard/ProtectedImage";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/form-controls";
import { useAuth } from "@/features/auth/auth-context";
import { donationSummary, listMyDonations } from "@/lib/donation-api";
import { listNotifications } from "@/lib/workflow-api";
import type { DonationSummary, DonationSummaryCounts } from "@/types/donations";
import type { NotificationsPageData } from "@/types/workflow";

const m = { div };

export function DonorDashboardPage() {
  const { user } = useAuth();
  const [counts, setCounts] = useState<DonationSummaryCounts | null>(null);
  const [recent, setRecent] = useState<DonationSummary[] | null>(null);
  const [notifications, setNotifications] =
    useState<NotificationsPageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = () => {
    setError(null);
    setRetrying(true);
    Promise.all([donationSummary(), listMyDonations({ page: 1, page_size: 5 })])
      .then(([summary, page]) => {
        setCounts(summary);
        setRecent(page.items);
      })
      .catch(() =>
        setError("Could not load your dashboard. Please try again."),
      )
      .finally(() => setRetrying(false));

    Promise.resolve(listNotifications(1))
      .then((data) => {
        if (data && Array.isArray(data.items)) {
          setNotifications(data);
        }
      })
      .catch(() => undefined);
  };

  useEffect(load, []);

  const cards = [
    {
      key: "active",
      label: "Active",
      hint: "Pending match or offered",
      icon: PackageOpen,
      accent: "amber" as const,
    },
    {
      key: "accepted",
      label: "Accepted",
      hint: "Matched & pickup in progress",
      icon: PackageCheck,
      accent: "teal" as const,
    },
    {
      key: "completed",
      label: "Completed",
      hint: "Delivered & recorded",
      icon: Truck,
      accent: "emerald" as const,
    },
  ] as const;

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6 sm:gap-8">
        {/* Prominent Welcome Banner */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: DASHBOARD_EASE }}
          className="relative overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-gradient-to-br from-[#071E1A] via-[#092C25] to-[#0B4035] p-6 text-[#F5F0E5] shadow-lg sm:p-8"
        >
          <div
            aria-hidden="true"
            className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-35"
          />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B9E4D5]/20 bg-[#102D27] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F1B84B]">
                  <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                  Donor overview
                </span>
                {counts && (
                  <span className="rounded-full border border-[#16A085]/35 bg-[#16A085]/15 px-3 py-1 text-xs font-medium text-[#B9E4D5]">
                    {counts.total} total {counts.total === 1 ? "donation" : "donations"}
                  </span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#F5F0E5] sm:text-3xl">
                Hello, {user?.full_name}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#D2D8D2]">
                Track your donations and their journey to organizations in need.
              </p>
            </div>

            <Button
              asChild
              size="lg"
              className="min-h-[44px] rounded-xl bg-[#F1B84B] font-semibold text-[#071E1A] shadow-md shadow-[#071E1A]/35 hover:bg-[#f5c76d]"
            >
              <Link to="/donations/new">
                <Plus aria-hidden="true" /> Create donation
              </Link>
            </Button>
          </div>
        </m.div>

        {error && (
          <ErrorBanner message={error} onRetry={load} retrying={retrying} />
        )}

        {/* Real DB-backed Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          {cards.map((card, index) => (
            <MetricCard
              key={card.key}
              index={index}
              label={card.label}
              hint={card.hint}
              icon={card.icon}
              accent={card.accent}
              value={
                counts ? (
                  counts[card.key] ?? 0
                ) : (
                  <Skeleton className="h-8 w-12 bg-[#0B4035]/10" />
                )
              }
            />
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Recent Donations */}
          <Card className="min-w-0 overflow-hidden border-[#0B4035]/12 bg-white shadow-sm lg:col-span-8">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-[#0B4035]/10 pb-4">
              <div className="min-w-0 flex-1">
                <CardTitle className="text-base font-semibold text-[#071E1A]">
                  Recent donations
                </CardTitle>
                <CardDescription>
                  {recent === null || recent.length === 0
                    ? "Your latest donation listings."
                    : recent.length === 1
                      ? "Showing your 1 most recent listing."
                      : `Showing your ${recent.length} most recent listings.`}
                </CardDescription>
              </div>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="shrink-0 text-[#0B4035] hover:bg-[#0B4035]/8"
              >
                <Link to="/donations">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              {recent === null && !error && <LoadingSkeleton rows={3} />}
              {recent !== null && recent.length === 0 && (
                <EmptyState
                  icon={PackageOpen}
                  description="You have not created any donations yet."
                  action={
                    <Button
                      asChild
                      size="sm"
                      className="rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
                    >
                      <Link to="/donations/new">Create your first donation</Link>
                    </Button>
                  }
                />
              )}
              {recent !== null && recent.length > 0 && (
                <ul className="flex flex-col divide-y divide-[#0B4035]/10">
                  {recent.map((donation) => (
                    <li
                      key={donation.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                        <ProtectedImage
                          src={donation.primary_image_url}
                          alt=""
                          className="h-11 w-11 shrink-0 rounded-xl border border-[#0B4035]/15 object-cover"
                          placeholderClassName="h-11 w-11 shrink-0 rounded-xl border border-[#0B4035]/10"
                          fallback={
                            <div
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#0B4035]/10 bg-[#F5F0E5] text-[#0B4035]/65"
                              aria-hidden="true"
                            >
                              <PackageOpen className="h-5 w-5" />
                            </div>
                          }
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/donations/${donation.id}`}
                            className="font-semibold text-[#071E1A] hover:text-[#16A085] hover:underline"
                          >
                            {donation.title}
                          </Link>
                          <p className="truncate text-xs text-[#0B4035]/75">
                            {donation.reference} ·{" "}
                            {donation.category_display_name} ·{" "}
                            {donation.quantity} {donation.unit} ·{" "}
                            {new Date(donation.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={donation.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Recent Notifications Preview (from existing /api/notifications) */}
          <Card className="min-w-0 overflow-hidden border-[#0B4035]/12 bg-white shadow-sm lg:col-span-4">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-[#0B4035]/10 pb-4">
              <div className="min-w-0 flex-1">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#071E1A]">
                  <Bell className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                  Notifications
                </CardTitle>
                <CardDescription>
                  {notifications
                    ? `${notifications.unread} unread updates`
                    : "Offer & pickup updates"}
                </CardDescription>
              </div>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="text-[#0B4035] hover:bg-[#0B4035]/8"
              >
                <Link to="/notifications">Open</Link>
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              {!notifications || notifications.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#0B4035]/15 bg-[#F5F0E5]/45 p-5 text-center text-xs leading-relaxed text-[#0B4035]/75">
                  No recent workflow notifications. Updates on offers, pickups,
                  and payments appear here.
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {notifications.items.slice(0, 3).map((item) => (
                    <li
                      key={item.id}
                      className={`rounded-xl border p-3 text-xs ${
                        item.read
                          ? "border-[#0B4035]/10 bg-[#F5F0E5]/30"
                          : "border-[#16A085]/35 bg-[#16A085]/8"
                      }`}
                    >
                      <p className="font-semibold text-[#071E1A]">
                        {item.title}
                      </p>
                      {item.body && (
                        <p className="mt-0.5 line-clamp-2 text-[#0B4035]/75">
                          {item.body}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-[#0B4035]/60">
                        {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardMotionRoot>
  );
}
