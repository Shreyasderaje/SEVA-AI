/** Donation detail: photos, AI-vs-confirmed categories, append-only timeline,
 * and cancellation (donor, while pending/offered) with a confirmation dialog. */

import { ArrowLeft, ArrowRight, Camera, Clock, FileText, MapPin, ShieldQuestion } from "lucide-react";
import { div } from "motion/react-m";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { ProtectedImage } from "@/components/dashboard/ProtectedImage";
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
import { ApiError } from "@/lib/api";
import { cancelDonation, getDonation } from "@/lib/donation-api";
import { DonationMatches } from "@/features/donations/DonationMatches";
import {
  DonationOffersSection,
  DonationPaymentSection,
} from "@/features/donations/DonationWorkflowPanels";

import type { DonationDetail } from "@/types/donations";

const m = { div };

export function DonationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [donation, setDonation] = useState<DonationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!id) return;
    setError(null);
    getDonation(id)
      .then(setDonation)
      .catch((err) =>
        setError(
          err instanceof ApiError && err.status === 404
            ? "Donation not found."
            : "Could not load this donation.",
        ),
      );
  }, [id]);

  if (error) {
    return (
      <DashboardMotionRoot>
        <Card className="mx-auto max-w-md rounded-2xl border-[#0B4035]/15 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[#071E1A]">
              <ShieldQuestion className="h-5 w-5 text-destructive" aria-hidden />
              {error}
            </CardTitle>
            <CardDescription className="text-[#0B4035]/75">
              The donation may not exist or may belong to another account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              asChild
              variant="outline"
              className="border-[#0B4035]/20 text-[#071E1A] hover:bg-[#0B4035]/5"
            >
              <Link to="/donations">Back to my donations</Link>
            </Button>
          </CardContent>
        </Card>
      </DashboardMotionRoot>
    );
  }

  if (!donation) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto flex max-w-5xl flex-col gap-4">
          <LoadingSkeleton rows={4} />
        </div>
      </DashboardMotionRoot>
    );
  }

  const handleCancel = async () => {
    if (!id) return;
    setCancelling(true);
    try {
      const updated = await cancelDonation(id);
      setDonation(updated);
      setConfirmOpen(false);
      toast.success("Donation cancelled");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not cancel the donation.");
      setConfirmOpen(false);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <DashboardMotionRoot>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <PageHeader
          eyebrow={donation.reference}
          title={donation.title}
          description={`${donation.category_display_name} · ${donation.quantity} ${donation.unit}`}
          actions={
            <>
              <StatusBadge status={donation.status} />
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
              >
                <Link to="/donations">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  All donations
                </Link>
              </Button>
              {donation.status === "pending" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmOpen(true)}
                  className="border-destructive/30 bg-white text-destructive hover:bg-destructive/10"
                >
                  Cancel donation
                </Button>
              )}
            </>
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Primary workflow column */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            {/* Photos */}
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <Camera className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Photographs
                  </CardTitle>
                  <CardDescription className="text-[#0B4035]/75">
                    The first photo is the primary image used for the AI suggestion;
                    the rest are supporting photographs.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {donation.images.map((image) => (
                      <div
                        key={image.id}
                        className="relative overflow-hidden rounded-xl border border-[#0B4035]/15 bg-[#F5F0E5]/40"
                      >
                        <ProtectedImage
                          src={image.url}
                          alt={`Donation photo ${image.position}`}
                          className="aspect-square w-full object-cover"
                          placeholderClassName="aspect-square w-full"
                        />
                        {image.position === 1 ? (
                          <Badge className="absolute left-2 top-2 bg-[#071E1A] text-[#F1B84B]">
                            Primary
                          </Badge>
                        ) : (
                          <Badge variant="muted" className="absolute left-2 top-2 bg-white/90 text-[#071E1A]">
                            Supporting
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </m.div>

            {/* Explainable matching (M3) — shown while the donation is unmatched */}
            {donation.status === "pending" && <DonationMatches donationId={donation.id} />}

            {/* Offer progress + payment workflow (M4) */}
            <DonationOffersSection
              donationId={donation.id}
              status={donation.status}
              unit={donation.unit}
            />
            {["accepted", "pickup_scheduled", "picked_up", "completed"].includes(
              donation.status,
            ) && <DonationPaymentSection donationId={donation.id} />}
          </div>

          {/* Metadata + Timeline column */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            {/* Details */}
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.05, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <FileText className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col divide-y divide-[#0B4035]/10 pt-2 text-sm">
                  <Row label="Category">
                    {donation.category_display_name}
                    {donation.subcategory_display_name
                      ? ` · ${donation.subcategory_display_name}`
                      : ""}
                  </Row>
                  <Row label="Quantity">{`${donation.quantity} ${donation.unit}`}</Row>
                  <Row label="Condition">
                    <span className="capitalize">
                      {donation.condition ? donation.condition.replace(/_/g, " ") : "—"}
                    </span>
                  </Row>
                  <Row label="Description">{donation.description ?? "—"}</Row>
                  <Row label="Pickup area">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#16A085]" aria-hidden />{" "}
                      {donation.pickup_area ?? "—"}
                    </span>
                  </Row>
                  <Row label="Exact coordinates">
                    {donation.location_consent && donation.pickup_latitude !== null
                      ? `${donation.pickup_latitude.toFixed(5)}, ${donation.pickup_longitude?.toFixed(5)} (stored with consent)`
                      : "Not stored"}
                  </Row>
                  {donation.pickup_window_start && donation.pickup_window_end && (
                    <Row label="Preferred window">
                      {new Date(donation.pickup_window_start).toLocaleString()} —{" "}
                      {new Date(donation.pickup_window_end).toLocaleString()}
                    </Row>
                  )}
                  <Row label="AI suggestion">
                    {donation.ai_predicted_category
                      ? `${donation.ai_predicted_category} (${((donation.ai_confidence ?? 0) * 100).toFixed(1)}%) — confirmed by you as ${donation.category_display_name}`
                      : "No AI suggestion used (manual category)"}
                  </Row>
                </CardContent>
              </Card>
            </m.div>

            {/* Append-only timeline */}
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.1, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <Clock className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Status timeline
                  </CardTitle>
                  <CardDescription className="text-[#0B4035]/75">
                    Every status change is recorded permanently — history cannot be
                    edited or deleted.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5">
                  <ol className="flex flex-col gap-0">
                    {donation.timeline.map((entry, index) => (
                      <li key={entry.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span
                            className="mt-1 h-2.5 w-2.5 rounded-full bg-[#16A085] ring-4 ring-[#16A085]/15"
                            aria-hidden
                          />
                          {index < donation.timeline.length - 1 && (
                            <span className="w-px flex-1 bg-[#0B4035]/15" aria-hidden />
                          )}
                        </div>
                        <div className="pb-5">
                          <p className="text-sm font-semibold capitalize text-[#071E1A]">
                            {entry.from_status ? (
                              <>
                                {entry.from_status.replace("_", " ")}{" "}
                                <ArrowRight className="inline h-3.5 w-3.5 text-[#16A085]" aria-hidden />{" "}
                                {entry.to_status.replace("_", " ")}
                              </>
                            ) : (
                              <>Created as {entry.to_status.replace("_", " ")}</>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-[#0B4035]/70">
                            {new Date(entry.created_at).toLocaleString()}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </m.div>
          </div>
        </div>

        {/* Cancel confirmation */}
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cancel this donation?</DialogTitle>
              <DialogDescription>
                {donation.title} ({donation.reference}) will be marked cancelled.
                This cannot be undone. Organizations will no longer be matched
                with this listing.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
                Keep donation
              </Button>
              <Button variant="destructive" onClick={handleCancel} disabled={cancelling}>
                {cancelling ? "Cancelling…" : "Cancel donation"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardMotionRoot>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="shrink-0 font-medium text-[#0B4035]/75">{label}</span>
      <span className="text-right text-[#071E1A]">{children}</span>
    </div>
  );
}
