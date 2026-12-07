/** Admin analytics overview (M5 §3) — DB-backed cards + charts + date filter. */

import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Handshake,
  HeartHandshake,
  Layers,
  PackageCheck,
  PackageOpen,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { div } from "motion/react-m";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  ErrorBanner,
} from "@/components/dashboard/DashboardPrimitives";
import { RecentNotificationsCard } from "@/components/dashboard/RecentNotificationsCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select, Skeleton } from "@/components/ui/form-controls";
import { apiFetch } from "@/lib/api";

const m = { div };

interface Analytics {
  range_days: number | null;
  generated_at: string;
  cards: Record<string, number>;
  donations_over_time: { week: string; count: number }[];
  donation_status: { status: string; count: number }[];
  donation_category: { category: string; count: number }[];
  org_verification: { status: string; count: number }[];
  offer_outcomes: { status: string; count: number }[];
  needs_status: { status: string; count: number }[];
  demo_data: Record<string, number>;
}

const CARD_META: {
  key: string;
  label: string;
  icon: LucideIcon;
  accent: "emerald" | "teal" | "amber";
}[] = [
  { key: "total_donors", label: "Donors", icon: Users, accent: "teal" },
  { key: "total_organizations", label: "Organizations", icon: Building2, accent: "emerald" },
  { key: "verified_organizations", label: "Verified orgs", icon: ShieldCheck, accent: "teal" },
  { key: "pending_organizations", label: "Pending applications", icon: Clock, accent: "amber" },
  { key: "total_donations", label: "Donations", icon: PackageOpen, accent: "emerald" },
  { key: "pending_donations", label: "Pending donations", icon: Layers, accent: "amber" },
  { key: "completed_donations", label: "Completed donations", icon: PackageCheck, accent: "teal" },
  { key: "active_needs", label: "Active needs", icon: HeartHandshake, accent: "teal" },
  { key: "fulfilled_needs", label: "Fulfilled needs", icon: CheckCircle2, accent: "emerald" },
  { key: "offers_sent", label: "Offers sent", icon: Send, accent: "amber" },
  { key: "offers_accepted", label: "Offers accepted", icon: Handshake, accent: "teal" },
  { key: "payments_awaiting_verification", label: "Payments awaiting verification", icon: CreditCard, accent: "amber" },
];

const ACCENT_ICON_STYLES = {
  emerald: "bg-[#0B4035]/10 text-[#0B4035] ring-[#0B4035]/15",
  teal: "bg-[#16A085]/12 text-[#0B4035] ring-[#16A085]/25",
  amber: "bg-[#F1B84B]/22 text-[#071E1A] ring-[#F1B84B]/35",
} as const;

export function AdminAnalyticsPage() {
  const [range, setRange] = useState<string>("30");
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const query = range === "all" ? "" : `?days=${range}`;
    apiFetch<Analytics>(`/api/admin/analytics${query}`)
      .then(setData)
      .catch(() => setError("Could not load the analytics overview."))
      .finally(() => setLoading(false));
  }, [range]);

  useEffect(load, [load]);

  const pendingOrgs = data?.cards.pending_organizations ?? 0;
  const pendingPayments = data?.cards.payments_awaiting_verification ?? 0;

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6 sm:gap-8">
        {/* Midnight Forest Admin Governance Header */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: DASHBOARD_EASE }}
          className="relative overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-gradient-to-br from-[#071E1A] via-[#092C25] to-[#0B4035] p-6 text-[#F5F0E5] shadow-lg sm:p-8"
        >
          <div
            aria-hidden="true"
            className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-35"
          />
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B9E4D5]/20 bg-[#102D27] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F1B84B]">
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Admin governance
                </span>
                {data?.generated_at && (
                  <span className="rounded-full border border-[#B9E4D5]/20 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-[#B9E4D5]">
                    Snapshot {new Date(data.generated_at).toLocaleString()}
                  </span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#F5F0E5] sm:text-3xl">
                Analytics overview
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#D2D8D2]">
                Database-backed statistics — aggregates include any demo records
                (counted separately below the charts).
              </p>

              {(pendingOrgs > 0 || pendingPayments > 0) && (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {pendingOrgs > 0 && (
                    <Link
                      to="/admin/organizations"
                      className="inline-flex items-center gap-2 rounded-xl border border-[#F1B84B]/45 bg-[#F1B84B]/15 px-3 py-1.5 text-xs font-semibold text-[#F1B84B] transition-colors hover:bg-[#F1B84B]/25"
                    >
                      {pendingOrgs} pending organization review{pendingOrgs === 1 ? "" : "s"}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                  )}
                  {pendingPayments > 0 && (
                    <Link
                      to="/admin/payments"
                      className="inline-flex items-center gap-2 rounded-xl border border-[#B9E4D5]/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#F5F0E5] transition-colors hover:bg-white/20"
                    >
                      {pendingPayments} payment{pendingPayments === 1 ? "" : "s"} awaiting verification
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                aria-label="Date range"
                value={range}
                onChange={(event) => setRange(event.target.value)}
                className="h-10 w-44 rounded-xl border-[#B9E4D5]/30 bg-[#102D27] text-sm text-[#F5F0E5]"
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="all">All time</option>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={load}
                disabled={loading}
                className="h-10 rounded-xl border-[#B9E4D5]/30 bg-[#102D27]/80 px-4 text-[#F5F0E5] hover:bg-[#0B4035] hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
                Refresh
              </Button>
            </div>
          </div>
        </m.div>

        {error && <ErrorBanner message={error} onRetry={load} retrying={loading} />}

        <RecentNotificationsCard
          requireProvider
          title="Admin activity notifications"
          description="New donations, organization applications, UPI setups, and payment verification alerts"
          emptyMessage="No recent admin notifications. New submissions and review alerts appear here."
          limit={3}
        />

        {loading && (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {CARD_META.map((card) => (
              <Skeleton key={card.key} className="h-24 w-full rounded-2xl bg-[#0B4035]/10" />
            ))}
          </div>
        )}

        {!loading && data && (
          <>
            {/* 12 Real DB-backed KPI cards */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {CARD_META.map((card, index) => {
                const value = data.cards[card.key] ?? 0;
                const needsAttention =
                  (card.key === "pending_organizations" ||
                    card.key === "payments_awaiting_verification") &&
                  value > 0;
                const Icon = card.icon;
                return (
                  <m.div
                    key={card.key}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.28,
                      delay: index * 0.025,
                      ease: DASHBOARD_EASE,
                    }}
                  >
                    <Card
                      className={`h-full rounded-2xl bg-white shadow-sm transition-shadow duration-200 hover:shadow-md ${
                        needsAttention
                          ? "border-[#F1B84B]/60 ring-1 ring-[#F1B84B]/25"
                          : "border-[#0B4035]/12"
                      }`}
                    >
                      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3 pt-4">
                        <div className="min-w-0 flex-1">
                          <CardDescription className="text-[11px] font-semibold uppercase leading-snug tracking-wide text-[#0B4035]/70">
                            {card.label}
                          </CardDescription>
                          <CardTitle className="mt-1.5 text-2xl font-bold tracking-tight text-[#071E1A] sm:text-3xl">
                            {value}
                          </CardTitle>
                        </div>
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${ACCENT_ICON_STYLES[card.accent]}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </CardHeader>
                    </Card>
                  </m.div>
                );
              })}
            </div>

            {/* Donations over time */}
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.12, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <TrendingUp className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Donations over time
                  </CardTitle>
                  <CardDescription className="text-[#0B4035]/75">
                    Weekly counts (ISO weeks)
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5">
                  {data.donations_over_time.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#0B4035]/70">
                      No donations in this period.
                    </p>
                  ) : (
                    <div className="h-64 min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <LineChart data={data.donations_over_time}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#D2D8D2" />
                          <XAxis dataKey="week" fontSize={11} stroke="#0B4035" />
                          <YAxis allowDecimals={false} fontSize={11} stroke="#0B4035" />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#071E1A",
                              border: "1px solid rgba(185, 228, 213, 0.2)",
                              borderRadius: "12px",
                              color: "#F5F0E5",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="count"
                            stroke="#16A085"
                            strokeWidth={2.5}
                            dot={{ fill: "#071E1A", stroke: "#16A085", strokeWidth: 2, r: 4 }}
                            activeDot={{ fill: "#F1B84B", stroke: "#071E1A", r: 5 }}
                            name="Donations"
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>
            </m.div>

            {/* Breakdown Charts + Demo Transparency */}
            <div className="grid gap-5 lg:grid-cols-2">
              <ChartCard
                title="Donation status distribution"
                data={data.donation_status}
                nameKey="status"
                valueKey="count"
                barColor="#0B4035"
              />
              <ChartCard
                title="Donations by category"
                data={data.donation_category}
                nameKey="category"
                valueKey="count"
                barColor="#16A085"
              />
              <ChartCard
                title="Organization verification"
                data={data.org_verification}
                nameKey="status"
                valueKey="count"
                barColor="#071E1A"
              />
              <ChartCard
                title="Offer outcomes (accepted vs declined)"
                data={data.offer_outcomes}
                nameKey="status"
                valueKey="count"
                barColor="#D99B26"
              />
              <ChartCard
                title="Needs status distribution"
                data={data.needs_status}
                nameKey="status"
                valueKey="count"
                barColor="#16A085"
              />

              {/* Demo transparency card */}
              <m.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.16, ease: DASHBOARD_EASE }}
              >
                <Card className="h-full overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                  <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                    <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                      <Sparkles className="h-4 w-4 text-[#F1B84B]" aria-hidden />
                      Demo data in these aggregates
                    </CardTitle>
                    <CardDescription className="text-[#0B4035]/75">
                      Demo records are synthetic and included where present — they are
                      never real user activity.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2.5 pt-5">
                    {Object.entries(data.demo_data).every(([, count]) => count === 0) ? (
                      <Badge variant="muted">No demo data in this database</Badge>
                    ) : (
                      Object.entries(data.demo_data).map(([name, count]) => (
                        <Badge key={name} variant="warning">
                          DEMO {name}: {count}
                        </Badge>
                      ))
                    )}
                  </CardContent>
                </Card>
              </m.div>
            </div>
          </>
        )}
      </div>
    </DashboardMotionRoot>
  );
}

function ChartCard({
  title,
  data,
  nameKey,
  valueKey,
  barColor,
}: {
  title: string;
  data: Record<string, unknown>[];
  nameKey: string;
  valueKey: string;
  barColor: string;
}) {
  return (
    <m.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.14, ease: DASHBOARD_EASE }}
    >
      <Card className="h-full overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
        <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
          <CardTitle className="text-base font-bold text-[#071E1A]">{title}</CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          {data.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#0B4035]/70">
              No data in this period.
            </p>
          ) : (
            <div className="h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D2D8D2" />
                  <XAxis dataKey={nameKey} fontSize={11} stroke="#0B4035" />
                  <YAxis allowDecimals={false} fontSize={11} stroke="#0B4035" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#071E1A",
                      border: "1px solid rgba(185, 228, 213, 0.2)",
                      borderRadius: "12px",
                      color: "#F5F0E5",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey={valueKey} fill={barColor} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </m.div>
  );
}
