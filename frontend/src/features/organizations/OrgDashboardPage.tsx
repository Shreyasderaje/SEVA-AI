/** Organization dashboard: verification banner, incoming offers cue & needs fulfilment (M3/M4). */

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Inbox,
  PackageCheck,
  PackageOpen,
  Plus,
  Search,
  XCircle,
} from "lucide-react";
import { div } from "motion/react-m";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  MetricCard,
  StatusBadge,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  changeNeedStatus,
  getMyOrganization,
  listMyNeeds,
  recordFulfilment,
} from "@/lib/organization-api";
import { listMyOffers } from "@/lib/workflow-api";
import type { Need, NeedStatus } from "@/types/needs";
import type { OrganizationApplication } from "@/types/organizations";
import type { Offer } from "@/types/workflow";

const m = { div };

const STATUS_BADGES: Record<string, { variant: "warning" | "success" | "destructive" | "muted"; label: string }> = {
  pending_verification: { variant: "warning", label: "Pending verification" },
  verified: { variant: "success", label: "Verified" },
  rejected: { variant: "destructive", label: "Rejected" },
  suspended: { variant: "destructive", label: "Suspended" },
};

const NEED_FILTERS: { value: "all" | NeedStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "closed", label: "Closed" },
];

export function OrgDashboardPage() {
  const [organization, setOrganization] = useState<OrganizationApplication | null>(null);
  const [orgLoaded, setOrgLoaded] = useState(false);
  const [needs, setNeeds] = useState<Need[] | null>(null);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | NeedStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fulfilTarget, setFulfilTarget] = useState<Need | null>(null);
  const [fulfilAmount, setFulfilAmount] = useState("");
  const [fulfilError, setFulfilError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setOrgLoaded(false);
    Promise.resolve(getMyOrganization())
      .then((org) => {
        setOrganization(org ?? null);
        setOrgLoaded(true);
      })
      .catch((err) => {
        // 404 = no application yet -> offer the application form.
        setOrganization(null);
        setOrgLoaded(true);
        setError(err?.status === 404 ? null : "Could not load your organization.");
      });
    Promise.resolve(listMyNeeds({ page: 1, page_size: 50 }))
      .then((page) => setNeeds(page?.items ?? []))
      .catch(() => setNeeds([]));
    Promise.resolve(listMyOffers(1))
      .then((page) => setOffers(page?.items ?? null))
      .catch(() => setOffers(null));
  }, []);

  useEffect(load, [load]);

  const applyStatus = organization?.verification_status ?? null;

  const pauseOrResume = async (need: Need) => {
    try {
      const updated = await changeNeedStatus(
        need.id,
        need.status === "active" ? "paused" : "active",
      );
      setNeeds((current) =>
        current ? current.map((n) => (n.id === updated.id ? updated : n)) : current,
      );
      toast.success(need.status === "active" ? "Need paused" : "Need resumed");
    } catch {
      toast.error("Could not change the need status.");
    }
  };

  const closeNeed = async (need: Need) => {
    try {
      const updated = await changeNeedStatus(need.id, "closed");
      setNeeds((current) =>
        current ? current.map((n) => (n.id === updated.id ? updated : n)) : current,
      );
      toast.success("Need closed");
    } catch {
      toast.error("Could not close the need.");
    }
  };

  const submitFulfilment = async () => {
    if (!fulfilTarget) return;
    const quantity = Number(fulfilAmount);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFulfilError("Enter a quantity greater than zero.");
      return;
    }
    try {
      const updated = await recordFulfilment(fulfilTarget.id, quantity);
      setNeeds((current) =>
        current ? current.map((n) => (n.id === updated.id ? updated : n)) : current,
      );
      setFulfilTarget(null);
      setFulfilAmount("");
      setFulfilError(null);
      toast.success("Fulfilled quantity recorded");
    } catch (err) {
      setFulfilError(err instanceof Error ? err.message : "Could not record fulfilment.");
    }
  };

  const needStats = useMemo(() => {
    const items = needs ?? [];
    const activeCount = items.filter((n) => n.status === "active").length;
    const totalReq = items.reduce((acc, n) => acc + n.quantity_required, 0);
    const totalFul = items.reduce((acc, n) => acc + n.quantity_fulfilled, 0);
    const pct = totalReq > 0 ? Math.min(100, Math.round((totalFul / totalReq) * 100)) : 0;
    return { activeCount, totalCount: items.length, totalReq, totalFul, pct };
  }, [needs]);

  const offerStats = useMemo(() => {
    if (offers === null) return null;
    const sent = offers.filter((o) => o.status === "sent");
    const accepted = offers.filter((o) => o.status === "accepted");
    return { sent, accepted, total: offers.length };
  }, [offers]);

  const filteredNeeds = useMemo(() => {
    if (!needs) return null;
    const q = searchQuery.trim().toLowerCase();
    return needs.filter((need) => {
      if (statusFilter !== "all" && need.status !== statusFilter) return false;
      if (!q) return true;
      return (
        need.title.toLowerCase().includes(q) ||
        (need.category_display_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [needs, searchQuery, statusFilter]);

  if (error) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto max-w-xl">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      </DashboardMotionRoot>
    );
  }

  if (!orgLoaded) {
    return (
      <DashboardMotionRoot>
        <LoadingSkeleton rows={4} />
      </DashboardMotionRoot>
    );
  }

  if (!organization) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto max-w-2xl py-6">
          <div className="relative overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-gradient-to-br from-[#071E1A] via-[#092C25] to-[#0B4035] p-8 text-center text-[#F5F0E5] shadow-lg">
            <div
              aria-hidden="true"
              className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-35"
            />
            <div className="relative z-10 flex flex-col items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#102D27] text-[#F1B84B] ring-1 ring-[#16A085]/35">
                <Building2 className="h-7 w-7" aria-hidden />
              </span>
              <h1 className="text-2xl font-bold tracking-tight">
                No organization application yet
              </h1>
              <p className="max-w-md text-sm leading-relaxed text-[#D2D8D2]">
                Submit your organization for verification to publish needs and receive
                donation matches.
              </p>
              <Button
                asChild
                size="lg"
                className="mt-2 min-h-[44px] rounded-xl bg-[#F1B84B] font-semibold text-[#071E1A] hover:bg-[#f5c76d]"
              >
                <Link to="/organization/apply">Start application</Link>
              </Button>
            </div>
          </div>
        </div>
      </DashboardMotionRoot>
    );
  }

  const badge = STATUS_BADGES[applyStatus ?? "pending_verification"];

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6 sm:gap-8">
        {/* Midnight Forest Organization Hero */}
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
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B9E4D5]/20 bg-[#102D27] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F1B84B]">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Organization workspace
                </span>
                <Badge variant={badge.variant}>{badge.label}</Badge>
                {organization.org_type && (
                  <span className="rounded-full border border-[#B9E4D5]/20 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-[#B9E4D5]">
                    {organization.org_type}
                  </span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#F5F0E5] sm:text-3xl">
                {organization.name}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-[#D2D8D2]">
                {[organization.address, organization.contact_email]
                  .filter(Boolean)
                  .join(" · ") || "Verified charity & relief partner workspace"}
              </p>
            </div>

            {organization.verification_status === "verified" && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  asChild
                  variant="outline"
                  className="min-h-[42px] rounded-xl border-[#B9E4D5]/30 bg-[#102D27]/80 text-[#F5F0E5] hover:bg-[#0B4035] hover:text-white"
                >
                  <Link to="/organization/offers">
                    <Inbox className="h-4 w-4 text-[#F1B84B]" aria-hidden />
                    Incoming offers
                    {offerStats && offerStats.sent.length > 0 && (
                      <span className="ml-1 rounded-full bg-[#F1B84B] px-1.5 py-0.5 text-[10px] font-bold text-[#071E1A]">
                        {offerStats.sent.length}
                      </span>
                    )}
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="min-h-[42px] rounded-xl border-[#B9E4D5]/30 bg-[#102D27]/80 text-[#F5F0E5] hover:bg-[#0B4035] hover:text-white"
                >
                  <Link to="/organization/payments">
                    <CreditCard className="h-4 w-4 text-[#B9E4D5]" aria-hidden />
                    Payment setup
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  className="min-h-[42px] rounded-xl bg-[#F1B84B] font-semibold text-[#071E1A] shadow-md shadow-[#071E1A]/35 hover:bg-[#f5c76d]"
                >
                  <Link to="/organization/needs/new">
                    <Plus aria-hidden /> Create need
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </m.div>

        {/* Verification status banner */}
        {applyStatus === "pending_verification" && (
          <Card className="border-[#F1B84B]/45 bg-[#F1B84B]/12 shadow-sm">
            <CardContent className="flex items-start gap-3.5 p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F1B84B]/25 text-[#071E1A]">
                <Clock className="h-5 w-5" aria-hidden />
              </span>
              <div className="text-sm">
                <p className="font-semibold text-[#071E1A]">
                  Your application is awaiting admin review.
                </p>
                <p className="mt-1 text-[#0B4035]/80">
                  Submitted {new Date(organization.created_at).toLocaleString()}. You will
                  be able to publish needs once an admin verifies your organization.
                </p>
              </div>
            </CardContent>
          </Card>
        )}
        {applyStatus === "rejected" && (
          <Card className="border-destructive/35 bg-destructive/10 shadow-sm">
            <CardContent className="flex items-start gap-3.5 p-4">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold text-destructive">
                  Your application was rejected.
                </p>
                <p className="mt-1 text-[#071E1A]/80">
                  Reason: {organization.rejection_reason ?? "not given"}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
        {applyStatus === "suspended" && (
          <Card className="border-destructive/35 bg-destructive/10 shadow-sm">
            <CardContent className="flex items-start gap-3.5 p-4">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold text-destructive">
                  Your organization is suspended.
                </p>
                <p className="mt-1 text-[#071E1A]/80">
                  Reason: {organization.rejection_reason ?? "not given"}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
        {applyStatus === "verified" && (
          <Card className="border-[#16A085]/30 bg-white shadow-sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-start gap-3 text-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#16A085]/15 text-[#0B4035]">
                  <CheckCircle2 className="h-5 w-5 text-[#16A085]" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold text-[#071E1A]">Organization verified.</p>
                  <p className="text-[#0B4035]/75">
                    You can publish needs and appear in donation matches.
                  </p>
                </div>
              </div>
              {organization.verified_at && (
                <span className="text-xs font-medium text-[#0B4035]/70">
                  Verified {new Date(organization.verified_at).toLocaleDateString()}
                </span>
              )}
            </CardContent>
          </Card>
        )}

        {/* Metrics Summary */}
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            index={0}
            label="Active needs"
            value={needStats.activeCount}
            hint={`${needStats.totalCount} total published`}
            icon={PackageOpen}
            accent="teal"
          />
          <MetricCard
            index={1}
            label="Pending offers"
            value={
              organization.verification_status !== "verified"
                ? 0
                : offerStats !== null
                  ? offerStats.sent.length
                  : "—"
            }
            hint={
              organization.verification_status !== "verified"
                ? "Requires verification"
                : offerStats !== null
                  ? `${offerStats.accepted.length} accepted in pickup`
                  : "Check Incoming offers"
            }
            icon={Inbox}
            accent="amber"
          />
          <MetricCard
            index={2}
            label="Fulfilment progress"
            value={`${needStats.pct}%`}
            hint={`${needStats.totalFul} of ${needStats.totalReq} units fulfilled`}
            icon={PackageCheck}
            accent="emerald"
          />
        </div>

        {/* Pending incoming offers spotlight for verified orgs */}
        {organization.verification_status === "verified" &&
          offerStats &&
          (offerStats.sent.length > 0 || offerStats.accepted.length > 0) && (
            <Card className="overflow-hidden border-[#16A085]/30 bg-white shadow-sm">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-[#0B4035]/10 bg-[#F5F0E5]/55 pb-4">
                <div className="min-w-0 flex-1">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <Inbox className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Incoming offer action queue
                  </CardTitle>
                  <CardDescription className="text-[#0B4035]/75">
                    {offerStats.sent.length} awaiting accept/decline ·{" "}
                    {offerStats.accepted.length} in pickup scheduling
                  </CardDescription>
                </div>
                <Button
                  asChild
                  size="sm"
                  className="shrink-0 rounded-xl bg-[#071E1A] text-white hover:bg-[#0B4035]"
                >
                  <Link to="/organization/offers">
                    Review queue
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="divide-y divide-[#0B4035]/10 pt-2">
                {[...offerStats.sent, ...offerStats.accepted].slice(0, 3).map((offer) => (
                  <div
                    key={offer.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#071E1A]">
                        {offer.donation_title ?? "Matched donation"}
                      </p>
                      <p className="truncate text-xs text-[#0B4035]/75">
                        {offer.donation_reference ?? "Offer"} · {offer.donation_quantity}{" "}
                        {offer.donation_unit}
                        {offer.score !== null ? ` · Score ${offer.score.toFixed(1)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={offer.status} />
                      <Button asChild variant="ghost" size="sm" className="text-[#0B4035]">
                        <Link to="/organization/offers">Open</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

        {/* Needs list with progress + filters */}
        <Card className="min-w-0 overflow-hidden border-[#0B4035]/12 bg-white shadow-sm">
          <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-[#071E1A]">
                  Your needs
                </CardTitle>
                <CardDescription className="text-[#0B4035]/75">
                  Active needs appear in donation matching for verified organizations.
                </CardDescription>
              </div>
              {organization.verification_status === "verified" && (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                >
                  <Link to="/organization/needs/new">
                    <Plus className="h-3.5 w-3.5" aria-hidden /> New need
                  </Link>
                </Button>
              )}
            </div>

            {needs !== null && needs.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label="Filter needs by status" className="flex flex-wrap gap-1.5">
                  {NEED_FILTERS.map((filter) => {
                    const active = statusFilter === filter.value;
                    return (
                      <button
                        key={filter.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setStatusFilter(filter.value)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? "bg-[#071E1A] text-[#F5F0E5]"
                            : "border border-[#0B4035]/15 bg-white text-[#0B4035] hover:bg-[#0B4035]/5"
                        }`}
                      >
                        {filter.label}
                      </button>
                    );
                  })}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#0B4035]/50"
                    aria-hidden
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter needs…"
                    aria-label="Filter needs"
                    className="h-9 rounded-xl border-[#0B4035]/20 bg-white pl-8 text-xs"
                  />
                </div>
              </div>
            )}
          </CardHeader>

          <CardContent className="pt-4">
            {needs === null && <LoadingSkeleton rows={3} />}
            {needs !== null && needs.length === 0 && (
              <EmptyState
                icon={PackageOpen}
                description="No needs published yet."
                action={
                  organization.verification_status === "verified" ? (
                    <Button
                      asChild
                      size="sm"
                      className="rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
                    >
                      <Link to="/organization/needs/new">Create your first need</Link>
                    </Button>
                  ) : undefined
                }
              />
            )}
            {filteredNeeds !== null && needs !== null && needs.length > 0 && filteredNeeds.length === 0 && (
              <EmptyState
                icon={PackageOpen}
                description="No needs match the current filter."
              />
            )}
            {filteredNeeds !== null && filteredNeeds.length > 0 && (
              <ul className="divide-y divide-[#0B4035]/10">
                {filteredNeeds.map((need) => {
                  const pct =
                    need.quantity_required > 0
                      ? Math.min(
                          100,
                          Math.round((need.quantity_fulfilled / need.quantity_required) * 100),
                        )
                      : 0;
                  return (
                    <li
                      key={need.id}
                      className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/organization/needs/${need.id}/edit`}
                            className="font-semibold text-[#071E1A] hover:text-[#16A085] hover:underline"
                          >
                            {need.title}
                          </Link>
                          <StatusBadge status={need.urgency} className="text-[10px]" />
                          <StatusBadge status={need.status} className="text-[10px]" />
                        </div>
                        <p className="text-xs text-[#0B4035]/75">
                          {need.category_display_name} · {need.quantity_fulfilled}/
                          {need.quantity_required} {need.unit} fulfilled ·{" "}
                          {need.remaining_quantity} remaining
                          {need.required_by
                            ? ` · Needed by ${new Date(need.required_by).toLocaleDateString()}`
                            : ""}
                        </p>
                        <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-[#0B4035]/10">
                          <m.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.45, ease: DASHBOARD_EASE }}
                            className={`h-full rounded-full ${
                              pct >= 100 ? "bg-[#071E1A]" : "bg-[#16A085]"
                            }`}
                          />
                        </div>
                      </div>

                      {need.status !== "fulfilled" && need.status !== "closed" && (
                        <div className="flex shrink-0 flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setFulfilTarget(need)}
                            className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                          >
                            Record fulfilment
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => pauseOrResume(need)}
                            className="text-[#0B4035]"
                          >
                            {need.status === "active" ? "Pause" : "Resume"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => closeNeed(need)}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            Close
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Organization Notification Summary (offers, pickups, payments & verification decisions) */}
        <RecentNotificationsCard
          requireProvider
          title="Organization notifications"
          description="Incoming offers, pickup updates, verified payments, and admin decisions"
          emptyMessage="No organization notifications yet. New offers, pickups, and admin updates appear here."
          limit={3}
        />

        {/* Fulfilment dialog */}
        <Dialog open={fulfilTarget !== null} onOpenChange={(open) => !open && setFulfilTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record fulfilled quantity</DialogTitle>
              <DialogDescription>
                {fulfilTarget?.title} — {fulfilTarget?.remaining_quantity}{" "}
                {fulfilTarget?.unit} remaining.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Input
                type="number"
                step="any"
                min="0"
                aria-label="Fulfilled quantity"
                value={fulfilAmount}
                onChange={(event) => setFulfilAmount(event.target.value)}
              />
              {fulfilError && <p className="text-sm text-destructive">{fulfilError}</p>}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setFulfilTarget(null)}>
                Cancel
              </Button>
              <Button
                onClick={submitFulfilment}
                className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
              >
                Record
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardMotionRoot>
  );
}
