/** Donor-facing offer progress + payment section for an accepted donation (M4). */

import { CreditCard, ExternalLink, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  ErrorBanner,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { openAuthorizedUrl, ProtectedImage } from "@/components/dashboard/ProtectedImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import {
  getDonationPaymentInfo,
  initiateOffer,
  listDonationOffers,
  submitPayment,
} from "@/lib/workflow-api";
import type { Offer, PaymentInfo, PaymentRecordView } from "@/types/workflow";

const OFFER_BADGES: Record<string, "warning" | "success" | "destructive" | "muted"> = {
  sent: "warning",
  accepted: "success",
  declined: "destructive",
  withdrawn: "muted",
};

export function DonationOffersSection({
  donationId,
  status,
  unit,
}: {
  donationId: string;
  status: string;
  unit: string;
}) {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [initiating, setInitiating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    listDonationOffers(donationId)
      .then((page) => setOffers(page.items))
      .catch(() => setError("Could not load the offer history."));
  };

  useEffect(load, [donationId]);

  const initiate = async () => {
    setInitiating(true);
    try {
      const result = await initiateOffer(donationId);
      toast.success(result.message);
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not send the offer.");
    } finally {
      setInitiating(false);
    }
  };

  return (
    <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
      <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
          <Send className="h-4 w-4 text-[#16A085]" aria-hidden />
          Offer progress
        </CardTitle>
        <CardDescription className="text-[#0B4035]/75">
          One organization at a time — the highest-ranked eligible organization is
          offered first; a decline automatically selects the next one.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 pt-5">
        {error && <ErrorBanner message={error} />}
        {offers === null && !error && <LoadingSkeleton rows={1} />}
        {offers !== null && offers.length === 0 && status === "pending" && (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-[#0B4035]/20 bg-[#F5F0E5]/55 p-4 text-sm text-[#0B4035]/80">
            <p>No offer has been sent yet.</p>
            <Button
              size="sm"
              onClick={initiate}
              disabled={initiating}
              className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
            >
              {initiating ? "Sending…" : "Send offer to the top match"}
            </Button>
          </div>
        )}
        {offers !== null && offers.length === 0 && status !== "pending" && (
          <p className="text-sm text-[#0B4035]/75">
            No offers have been sent for this donation.
          </p>
        )}
        {offers?.map((offer) => (
          <div
            key={offer.id}
            className="rounded-xl border border-[#0B4035]/12 bg-[#F5F0E5]/25 p-3.5 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#071E1A]">
                {offer.organization_name ?? "Organization"}
              </p>
              <Badge variant={OFFER_BADGES[offer.status] ?? "secondary"}>
                {offer.status}
              </Badge>
            </div>
            {offer.score !== null && (
              <p className="mt-1 text-xs text-[#0B4035]/75">
                Match score {offer.score.toFixed(1)} at offer time (snapshot preserved).
              </p>
            )}
            {offer.status === "declined" && offer.decline_reason && (
              <p className="mt-1 text-xs font-medium text-destructive">
                Declined: {offer.decline_reason}
              </p>
            )}
            {offer.pickup_date && (
              <p className="mt-1 text-xs text-[#0B4035]/80">
                Pickup {offer.pickup_date}
                {offer.pickup_window_start != null && offer.pickup_window_end != null
                  ? ` · ${new Date(offer.pickup_window_start).toLocaleTimeString()}–${new Date(offer.pickup_window_end).toLocaleTimeString()}`
                  : ""}
                {offer.pickup_instructions ? ` · ${offer.pickup_instructions}` : ""}
              </p>
            )}
            {offer.quantity_received !== null && (
              <p className="mt-1 text-xs font-medium text-[#0B4035]">
                Received: {offer.quantity_received} {unit}
              </p>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function DonationPaymentSection({ donationId }: { donationId: string }) {
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const [payments, setPayments] = useState<PaymentRecordView[] | null>(null);
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const loadPayments = () => {
    import("@/lib/workflow-api").then(({ listMyPayments }) =>
      listMyPayments()
        .then((rows) =>
          setPayments(rows.filter((p) => p.donation_id === donationId)),
        )
        .catch(() => setPayments([])),
    );
  };

  useEffect(() => {
    getDonationPaymentInfo(donationId)
      .then(setInfo)
      .catch(() => setUnavailable(true));
    loadPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [donationId]);

  const submit = async () => {
    setError(null);
    if (info === null) return;
    if (!/^[a-zA-Z0-9]{6,40}$/.test(reference.trim())) {
      setError("The transaction reference must be 6–40 letters/digits.");
      return;
    }
    setBusy(true);
    try {
      await submitPayment({
        donation_id: donationId,
        organization_id: info.organization_id,
        transaction_reference: reference.trim(),
        amount: amount ? Number(amount) : undefined,
      });
      toast.success("Payment reference submitted — an admin will verify it manually.");
      setReference("");
      setAmount("");
      loadPayments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit the payment reference.");
    } finally {
      setBusy(false);
    }
  };

  if (unavailable) return null; // payment not applicable — workflow stays usable

  return (
    <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
      <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
          <CreditCard className="h-4 w-4 text-[#16A085]" aria-hidden /> Payment (UPI —
          manual verification)
        </CardTitle>
        <CardDescription className="text-[#0B4035]/75">
          Payment happens in your own UPI app, outside SEVA-AI. A submitted
          reference is NOT proof of payment — an admin verifies it manually.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pt-5">
        {info === null && !unavailable && <LoadingSkeleton rows={1} />}
        {info && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#0B4035]/12 bg-[#071E1A] p-4 text-sm text-[#F5F0E5]">
            <p>
              Pay <strong className="text-white">{info.organization_name}</strong> at UPI ID{" "}
              <strong className="text-[#F1B84B]">{info.upi_id}</strong>
            </p>
            {info.qr_url && (
              <div className="flex items-center gap-3">
                <ProtectedImage
                  src={info.qr_url}
                  alt="Organization UPI QR code"
                  className="h-32 w-32 rounded-lg border border-white/15 bg-white object-contain p-1"
                  placeholderClassName="h-32 w-32 rounded-lg border border-white/15"
                />
                <a
                  href={info.qr_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => {
                    event.preventDefault();
                    void openAuthorizedUrl(info.qr_url!).then((ok) => {
                      if (!ok) toast.error("Could not open UPI QR image.");
                    });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B9E4D5] hover:text-white hover:underline"
                >
                  Open QR <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </div>
            )}
            <p className="text-xs leading-relaxed text-[#D2D8D2]">{info.instructions}</p>
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-xl border border-[#0B4035]/12 bg-[#F5F0E5]/55 p-4">
          <p className="text-sm font-semibold text-[#071E1A]">
            Submit your payment reference
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="txn_ref" className="text-[#071E1A]">
              Transaction reference
            </Label>
            <Input
              id="txn_ref"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              aria-invalid={Boolean(error)}
              className="border-[#0B4035]/20 bg-white"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="txn_amount" className="text-[#071E1A]">
              Amount (optional)
            </Label>
            <Input
              id="txn_amount"
              type="number"
              step="any"
              min="0"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="border-[#0B4035]/20 bg-white"
            />
          </div>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <Button
            onClick={submit}
            disabled={busy}
            className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
          >
            {busy ? "Submitting…" : "Submit reference for verification"}
          </Button>
        </div>

        {payments !== null && payments.length > 0 && (
          <ul className="flex flex-col gap-2 text-xs">
            {payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-[#0B4035]/10 bg-white px-3 py-2"
              >
                <span className="font-semibold text-[#071E1A]">
                  {payment.transaction_reference}
                </span>
                <StatusBadge status={payment.status} className="text-[10px]" />
                {payment.rejection_reason && (
                  <span className="text-destructive">{payment.rejection_reason}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
