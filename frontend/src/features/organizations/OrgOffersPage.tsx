/** Organization incoming offers (M4): action queue, filters, lifecycle & pickup. */

import {
  CalendarClock,
  CheckCircle2,
  Inbox,
  PackageCheck,
  RefreshCw,
  Search,
  Sparkles,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import { div } from "motion/react-m";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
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
import { Textarea } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import {
  acceptOffer,
  completeOffer,
  declineOffer,
  listMyOffers,
  markPickedUp,
  schedulePickup,
} from "@/lib/workflow-api";
import type { Offer, OfferStatus } from "@/types/workflow";

const m = { div };

const STATUS_TABS: { value: "all" | OfferStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Declined" },
  { value: "withdrawn", label: "Withdrawn" },
];

const LIFECYCLE_STAGES = [
  { key: "received", label: "Offer received", icon: Inbox },
  { key: "accepted", label: "Accepted", icon: CheckCircle2 },
  { key: "scheduled", label: "Pickup scheduled", icon: CalendarClock },
  { key: "completed", label: "Completed", icon: PackageCheck },
] as const;

function getOfferStage(offer: Offer): {
  stepIndex: number;
  progressPct: number;
  terminated: boolean;
  nextAction: string;
} {
  if (offer.status === "declined") {
    return {
      stepIndex: 0,
      progressPct: 12,
      terminated: true,
      nextAction: "Declined — passed automatically to the next eligible organization.",
    };
  }
  if (offer.status === "withdrawn") {
    return {
      stepIndex: 0,
      progressPct: 12,
      terminated: true,
      nextAction: "Withdrawn — no further organization action needed.",
    };
  }
  if (offer.status === "sent") {
    return {
      stepIndex: 0,
      progressPct: 25,
      terminated: false,
      nextAction: "Next: Review the match factors and accept or decline this offer.",
    };
  }
  if (offer.quantity_received !== null) {
    return {
      stepIndex: 3,
      progressPct: 100,
      terminated: false,
      nextAction: "Completed — received quantity recorded against your need.",
    };
  }
  if (offer.pickup_date) {
    return {
      stepIndex: 2,
      progressPct: 75,
      terminated: false,
      nextAction: "Next: Mark picked up on collection, then record final quantity received.",
    };
  }
  return {
    stepIndex: 1,
    progressPct: 50,
    terminated: false,
    nextAction: "Next: Schedule a pickup date and time window to notify the donor.",
  };
}

export function OrgOffersPage() {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | OfferStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<Offer | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [scheduleTarget, setScheduleTarget] = useState<Offer | null>(null);
  const [completeTarget, setCompleteTarget] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    listMyOffers()
      .then((page) => setOffers(page.items))
      .catch(() => setError("Could not load your offers."));
  }, []);

  useEffect(load, [load]);

  const replace = (updated: Offer) =>
    setOffers((current) =>
      current
        ? current.map((o) =>
            o.id === updated.id
              ? {
                  ...o,
                  ...updated,
                  donation_title: updated.donation_title ?? o.donation_title,
                  donation_reference:
                    updated.donation_reference ?? o.donation_reference,
                  donation_quantity:
                    updated.donation_quantity ?? o.donation_quantity,
                  donation_unit: updated.donation_unit ?? o.donation_unit,
                }
              : o,
          )
        : current,
    );

  const act = async (action: () => Promise<Offer>, success: string) => {
    setBusy(true);
    try {
      const updated = await action();
      replace(updated);
      toast.success(success);
      return updated;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "The action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const countsByStatus = useMemo(() => {
    const items = offers ?? [];
    return {
      all: items.length,
      sent: items.filter((o) => o.status === "sent").length,
      accepted: items.filter((o) => o.status === "accepted").length,
      declined: items.filter((o) => o.status === "declined").length,
      withdrawn: items.filter((o) => o.status === "withdrawn").length,
    };
  }, [offers]);

  const filteredOffers = useMemo(() => {
    if (!offers) return null;
    const q = searchQuery.trim().toLowerCase();
    return offers.filter((offer) => {
      if (statusFilter !== "all" && offer.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (offer.donation_title ?? "").toLowerCase().includes(q) ||
        (offer.donation_reference ?? "").toLowerCase().includes(q)
      );
    });
  }, [offers, searchQuery, statusFilter]);

  const hasFilters = statusFilter !== "all" || searchQuery.trim() !== "";

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="Action queue"
          title="Incoming offers"
          description="Review matched donations in sequential priority order, schedule pickups, and record delivered quantities."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {offers !== null && (
                <span className="rounded-full border border-[#0B4035]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#071E1A]">
                  {countsByStatus.sent} awaiting response
                </span>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={load}
                className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                Refresh
              </Button>
            </div>
          }
        />

        {/* Filter & search toolbar */}
        {offers !== null && offers.length > 0 && (
          <Card className="border-[#0B4035]/12 bg-white shadow-sm">
            <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter offers by status"
                className="flex flex-wrap gap-1.5"
              >
                {STATUS_TABS.map((tab) => {
                  const active = statusFilter === tab.value;
                  const count = countsByStatus[tab.value];
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(tab.value)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#071E1A] text-[#F5F0E5]"
                          : "border border-[#0B4035]/15 bg-[#F5F0E5]/45 text-[#0B4035] hover:bg-[#0B4035]/10"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active
                            ? "bg-[#F1B84B] text-[#071E1A]"
                            : "bg-white text-[#0B4035]"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/50"
                    aria-hidden
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title or reference…"
                    aria-label="Search offers"
                    className="h-9 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 pl-9 text-xs"
                  />
                </div>
                {hasFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStatusFilter("all");
                      setSearchQuery("");
                    }}
                    className="shrink-0 text-xs text-[#0B4035]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Clear
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {error && <ErrorBanner message={error} onRetry={load} />}

        {!offers && !error && <LoadingSkeleton rows={3} />}

        {offers !== null && offers.length === 0 && (
          <EmptyState
            icon={Inbox}
            description="No offers yet. When a donor's donation matches one of your active needs, the offer appears here with its matching explanation."
          />
        )}

        {offers !== null && offers.length > 0 && filteredOffers?.length === 0 && (
          <EmptyState
            icon={Inbox}
            title="No offers match these filters"
            description="Try selecting a different status tab or clearing your search query."
          />
        )}

        {filteredOffers?.map((offer, index) => {
          const stage = getOfferStage(offer);
          return (
            <m.div
              key={offer.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: index * 0.04, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg font-bold text-[#071E1A]">
                          {offer.donation_title ?? "Donation"}
                        </CardTitle>
                        <StatusBadge status={offer.status} />
                      </div>
                      <CardDescription className="mt-1 text-[#0B4035]/75">
                        {offer.donation_reference} · {offer.donation_quantity}{" "}
                        {offer.donation_unit} offered
                      </CardDescription>
                    </div>

                    {offer.score !== null && (
                      <div className="rounded-xl bg-[#071E1A] px-3.5 py-2 text-right text-white shadow-sm">
                        <p className="text-lg font-bold leading-none text-[#F1B84B]">
                          {offer.score.toFixed(1)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#B9E4D5]">
                          Match score
                          {offer.rank_at_offer !== null
                            ? ` · rank ${offer.rank_at_offer} at offer time`
                            : ""}
                        </p>
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col gap-4 pt-5">
                  {/* 4-Stage Offer Lifecycle */}
                  <div className="rounded-xl border border-[#0B4035]/10 bg-[#F5F0E5]/45 p-3.5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#071E1A]">
                        Offer lifecycle
                      </span>
                      <span className="font-medium text-[#0B4035]/80">
                        {stage.nextAction}
                      </span>
                    </div>
                    <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[#0B4035]/12">
                      <m.div
                        initial={{ width: 0 }}
                        animate={{ width: `${stage.progressPct}%` }}
                        transition={{ duration: 0.4, ease: DASHBOARD_EASE }}
                        className={`h-full rounded-full ${
                          stage.terminated ? "bg-destructive/75" : "bg-[#16A085]"
                        }`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {LIFECYCLE_STAGES.map((item, idx) => {
                        const completed = !stage.terminated && idx <= stage.stepIndex;
                        const active = !stage.terminated && idx === stage.stepIndex;
                        return (
                          <div
                            key={item.key}
                            className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                              active
                                ? "bg-[#071E1A] font-semibold text-[#F5F0E5]"
                                : completed
                                  ? "bg-[#16A085]/15 font-medium text-[#071E1A]"
                                  : "bg-white/70 text-[#0B4035]/60"
                            }`}
                          >
                            <item.icon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active
                                  ? "text-[#F1B84B]"
                                  : completed
                                    ? "text-[#16A085]"
                                    : "text-[#0B4035]/40"
                              }`}
                              aria-hidden
                            />
                            <span className="truncate">{item.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Match factor breakdown */}
                  {offer.factor_snapshot && (
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0B4035]/75">
                        <Sparkles className="h-3.5 w-3.5 text-[#16A085]" aria-hidden />
                        Matching factors
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                        {Object.entries(offer.factor_snapshot.factors).map(([name, factor]) => (
                          <div
                            key={name}
                            className="rounded-lg border border-[#0B4035]/10 bg-[#F5F0E5]/30 px-2.5 py-2"
                          >
                            <p className="capitalize text-[#0B4035]/70">
                              {name.replace("_", " ")}
                            </p>
                            <p className="mt-0.5 font-semibold text-[#071E1A]">
                              {factor.score.toFixed(2)} × {factor.weight.toFixed(2)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {offer.reason_text && (
                    <p className="text-xs leading-relaxed text-[#0B4035]/80">
                      {offer.reason_text}
                    </p>
                  )}
                  {offer.decline_reason && (
                    <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                      Declined: {offer.decline_reason}
                    </p>
                  )}
                  {offer.pickup_date && (
                    <div className="flex items-center gap-2 rounded-lg border border-[#16A085]/25 bg-[#16A085]/8 px-3 py-2 text-xs font-medium text-[#071E1A]">
                      <Truck className="h-3.5 w-3.5 shrink-0 text-[#16A085]" aria-hidden />
                      <span>
                        Pickup {offer.pickup_date}{" "}
                        {offer.pickup_window_start && offer.pickup_window_end && (
                          <>
                            · {new Date(offer.pickup_window_start).toLocaleTimeString()} –{" "}
                            {new Date(offer.pickup_window_end).toLocaleTimeString()}
                          </>
                        )}
                        {offer.pickup_instructions ? ` · ${offer.pickup_instructions}` : ""}
                      </span>
                    </div>
                  )}
                  {offer.quantity_received !== null && (
                    <p className="rounded-lg border border-[#0B4035]/15 bg-[#F5F0E5]/55 px-3 py-2 text-xs font-semibold text-[#071E1A]">
                      Received: {offer.quantity_received} {offer.donation_unit}
                    </p>
                  )}

                  {/* Preserved workflow action buttons */}
                  {(offer.status === "sent" || offer.status === "accepted") && (
                    <div className="flex flex-wrap items-center gap-2.5 border-t border-[#0B4035]/10 pt-3">
                      {offer.status === "sent" && (
                        <>
                          <Button
                            onClick={() =>
                              act(() => acceptOffer(offer.id), "Offer accepted — schedule the pickup.")
                            }
                            disabled={busy}
                            className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
                          >
                            <CheckCircle2 aria-hidden /> Accept
                          </Button>
                          <Button
                            variant="destructive"
                            onClick={() => setDeclineTarget(offer)}
                            disabled={busy}
                          >
                            <XCircle aria-hidden /> Decline
                          </Button>
                        </>
                      )}
                      {offer.status === "accepted" && (
                        <Button
                          variant="outline"
                          onClick={() => setScheduleTarget(offer)}
                          className="border-[#0B4035]/25 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                        >
                          Schedule pickup
                        </Button>
                      )}
                      {offer.pickup_date && offer.status === "accepted" && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            act(() => markPickedUp(offer.id), "Marked as picked up")
                          }
                          disabled={busy}
                          className="border-[#0B4035]/25 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                        >
                          Mark picked up
                        </Button>
                      )}
                      {offer.status === "accepted" && offer.pickup_date && (
                        <Button
                          onClick={() => setCompleteTarget(offer)}
                          disabled={busy}
                          className="bg-[#16A085] text-white hover:bg-[#0B4035]"
                        >
                          Mark completed
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </m.div>
          );
        })}

        {/* Decline dialog */}
        <Dialog open={declineTarget !== null} onOpenChange={(open) => !open && setDeclineTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Decline this offer?</DialogTitle>
              <DialogDescription>
                Only this offer is declined — the donation continues to the next
                eligible organization. Your reason is shared with the donor.
              </DialogDescription>
            </DialogHeader>
            <Textarea
              aria-label="Decline reason (optional)"
              placeholder="Reason (optional)"
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
            />
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDeclineTarget(null)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  if (!declineTarget) return;
                  const declined = await act(
                    async () => {
                      await declineOffer(declineTarget.id, declineReason.trim() || undefined);
                      return declineTarget;
                    },
                    "Offer declined — the next candidate is being selected.",
                  );
                  if (declined) {
                    setDeclineTarget(null);
                    setDeclineReason("");
                    load(); // refresh with the next offer
                  }
                }}
              >
                Decline
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Pickup scheduling dialog */}
        <PickupDialog
          offer={scheduleTarget}
          busy={busy}
          onClose={() => setScheduleTarget(null)}
          onSubmit={async (payload) => {
            if (!scheduleTarget) return;
            const updated = await act(() => schedulePickup(scheduleTarget.id, payload), "Pickup scheduled.");
            if (updated) setScheduleTarget(null);
          }}
        />

        {/* Completion dialog */}
        <CompleteDialog
          offer={completeTarget}
          busy={busy}
          onClose={() => setCompleteTarget(null)}
          onSubmit={async (quantity) => {
            if (!completeTarget) return;
            const updated = await act(() => completeOffer(completeTarget.id, quantity), "Donation completed.");
            if (updated) setCompleteTarget(null);
          }}
        />
      </div>
    </DashboardMotionRoot>
  );
}

function PickupDialog({
  offer,
  busy,
  onClose,
  onSubmit,
}: {
  offer: Offer | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: { pickup_date: string; pickup_window_start: string; pickup_window_end: string; instructions?: string }) => Promise<void>;
}) {
  const [pickupDate, setPickupDate] = useState("2026-11-15");
  const [start, setStart] = useState("2026-11-15T10:00");
  const [end, setEnd] = useState("2026-11-15T12:00");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={offer !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Schedule pickup</DialogTitle>
          <DialogDescription>
            Propose a date and time window — the donor is notified instantly.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pickup_date">Pickup date</Label>
            <Input id="pickup_date" type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="window_start">Window start</Label>
              <Input id="window_start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="window_end">Window end</Label>
              <Input id="window_end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="instructions">Instructions (optional)</Label>
            <Textarea id="instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={busy}
            onClick={async () => {
              if (new Date(end) <= new Date(start)) {
                setError("The window end must be after its start.");
                return;
              }
              setError(null);
              await onSubmit({
                pickup_date: pickupDate,
                pickup_window_start: start,
                pickup_window_end: end,
                instructions: instructions || undefined,
              });
            }}
          >
            {busy ? "Scheduling…" : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompleteDialog({
  offer,
  busy,
  onClose,
  onSubmit,
}: {
  offer: Offer | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (quantity: number) => Promise<void>;
}) {
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={offer !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark donation completed</DialogTitle>
          <DialogDescription>
            Record the quantity ACTUALLY received — it updates the need's
            fulfilled quantity and cannot exceed the donated amount.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Input
            type="number"
            step="any"
            min="0"
            aria-label="Quantity received"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={busy}
            onClick={async () => {
              const value = Number(quantity);
              if (!Number.isFinite(value) || value <= 0) {
                setError("Enter a quantity greater than zero.");
                return;
              }
              setError(null);
              await onSubmit(value);
            }}
          >
            {busy ? "Completing…" : "Complete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
