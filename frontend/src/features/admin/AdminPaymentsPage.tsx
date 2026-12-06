/** Admin payment review queue (M4 §9) — verify/reject with reasons. */

import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldCheck,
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
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { openAuthorizedUrl } from "@/components/dashboard/ProtectedImage";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import {
  adminListPayments,
  adminRejectPayment,
  adminVerifyPayment,
} from "@/lib/workflow-api";
import type { PaymentRecordView } from "@/types/workflow";

const m = { div };

const STATUS_TABS = [
  { value: "submitted_unverified", label: "Pending verification" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
] as const;

export function AdminPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRecordView[] | null>(null);
  const [status, setStatus] = useState("submitted_unverified");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecordView | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    adminListPayments({ status: status || undefined })
      .then((page) => setPayments(page.items))
      .catch(() => setError("Could not load the payment queue."));
  }, [status]);

  useEffect(load, [load]);

  const verify = async (payment: PaymentRecordView) => {
    setBusy(true);
    try {
      const updated = await adminVerifyPayment(payment.id);
      setPayments((current) =>
        current ? current.filter((p) => p.id !== updated.id) : current,
      );
      toast.success("Payment verified.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    if (reason.trim().length < 3) {
      setReasonError("A reason is required to reject a payment.");
      return;
    }
    setBusy(true);
    try {
      const updated = await adminRejectPayment(rejectTarget.id, reason.trim());
      setPayments((current) =>
        current ? current.filter((p) => p.id !== updated.id) : current,
      );
      toast.success("Payment rejected.");
      setRejectTarget(null);
      setReason("");
      setReasonError(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Rejection failed.");
    } finally {
      setBusy(false);
    }
  };

  const filteredPayments = useMemo(() => {
    if (!payments) return null;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.transaction_reference.toLowerCase().includes(q) ||
        p.organization_id.toLowerCase().includes(q) ||
        (p.donation_id ?? "").toLowerCase().includes(q),
    );
  }, [payments, searchQuery]);

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="Manual audit queue"
          title="Payment verification"
          description="Inspect donor-submitted UPI transaction references and authorized receipts before marking entries verified or rejected."
          actions={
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
          }
        />

        {/* Manual verification disclaimer */}
        <div className="flex items-start gap-3 rounded-2xl border border-[#16A085]/25 bg-[#071E1A] p-4 text-xs leading-relaxed text-[#D2D8D2] shadow-sm">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#F1B84B]" aria-hidden />
          <p>
            SEVA-AI does not process actual payments or operate a payment gateway. Donors pay
            directly in their own UPI app — verify references against the receiving
            organization's statement before approving.
          </p>
        </div>

        {/* Filter & search toolbar */}
        <Card className="border-[#0B4035]/12 bg-white shadow-sm">
          <CardContent className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div
              role="tablist"
              aria-label="Filter payments by status"
              className="flex flex-wrap gap-1.5"
            >
              {STATUS_TABS.map((tab) => {
                const active = status === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatus(tab.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[#071E1A] text-[#F5F0E5]"
                        : "border border-[#0B4035]/15 bg-[#F5F0E5]/45 text-[#0B4035] hover:bg-[#0B4035]/10"
                    }`}
                  >
                    {tab.value === "submitted_unverified" && (
                      <Clock className="h-3 w-3" aria-hidden />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/50"
                  aria-hidden
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter reference or ID…"
                  aria-label="Filter transaction references"
                  className="h-9 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 pl-9 text-xs"
                />
              </div>
              <Select
                aria-label="Filter by payment status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="h-9 w-full rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 text-xs sm:w-52"
              >
                <option value="submitted_unverified">Pending verification</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        {error && <ErrorBanner message={error} onRetry={load} />}

        {!payments && !error && <LoadingSkeleton rows={3} />}

        {filteredPayments && filteredPayments.length === 0 && (
          <EmptyState
            icon={CreditCard}
            description="No payments with this status."
          />
        )}

        {filteredPayments &&
          filteredPayments.map((payment, index) => (
            <m.div
              key={payment.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: index * 0.03, ease: DASHBOARD_EASE }}
            >
              <Card
                className={`overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm ${
                  payment.status === "submitted_unverified"
                    ? "border-l-4 border-l-[#F1B84B]"
                    : ""
                }`}
              >
                <CardContent className="flex flex-col gap-3.5 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="rounded-lg bg-[#071E1A] px-2.5 py-1 font-mono text-sm font-bold text-[#F1B84B]">
                          {payment.transaction_reference}
                        </span>
                        {payment.amount !== null && (
                          <span className="rounded-lg bg-[#F5F0E5] px-2.5 py-1 text-sm font-bold text-[#071E1A]">
                            ₹{payment.amount.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-[#0B4035]/75">
                        Submitted {new Date(payment.created_at).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge status={payment.status} />
                  </div>

                  {payment.rejection_reason && (
                    <p className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                      Reason: {payment.rejection_reason}
                    </p>
                  )}

                  {payment.organization_id && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#0B4035]/10 bg-[#F5F0E5]/45 px-3.5 py-2 text-xs text-[#0B4035]/85">
                      <span>For organization {payment.organization_id}</span>
                      {payment.donation_id && (
                        <>
                          <span>·</span>
                          <span>
                            Donation{" "}
                            <Link
                              to={`/donations/${payment.donation_id}`}
                              className="font-semibold text-[#0B4035] hover:text-[#16A085] hover:underline"
                            >
                              {payment.donation_id.slice(0, 8)}…
                            </Link>
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#0B4035]/10 pt-3">
                    <div>
                      {payment.has_receipt && payment.receipt_url && (
                        <a
                          href={payment.receipt_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => {
                            event.preventDefault();
                            void openAuthorizedUrl(payment.receipt_url!).then((ok) => {
                              if (!ok) toast.error("Could not open payment receipt.");
                            });
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4035] hover:text-[#16A085] hover:underline"
                        >
                          <FileCheck2 className="h-4 w-4 text-[#16A085]" aria-hidden />
                          Open receipt (authorized)
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      )}
                    </div>
                    {payment.status === "submitted_unverified" && (
                      <div className="flex flex-wrap gap-2.5">
                        <Button
                          size="sm"
                          onClick={() => verify(payment)}
                          disabled={busy}
                          className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                          Verify payment
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            setReason("");
                            setReasonError(null);
                            setRejectTarget(payment);
                          }}
                          disabled={busy}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </m.div>
          ))}

        {/* Reject dialog */}
        <Dialog open={rejectTarget !== null} onOpenChange={(open) => !open && setRejectTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject this payment?</DialogTitle>
              <DialogDescription>
                The donor is notified with your reason. The donation workflow is not
                affected by payment decisions.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="payment-reject-reason">Rejection reason</Label>
              <Textarea
                id="payment-reject-reason"
                aria-label="Rejection reason"
                placeholder="e.g. Reference not found in the organization's statement"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              {reasonError && <p className="text-sm font-medium text-destructive">{reasonError}</p>}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setRejectTarget(null)}>Cancel</Button>
              <Button variant="destructive" onClick={reject} disabled={busy}>
                {busy ? "Rejecting…" : "Reject payment"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardMotionRoot>
  );
}
