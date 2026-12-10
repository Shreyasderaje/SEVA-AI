/** Admin payment verification (M4 §9):
 *  1. Organization UPI Setup — approve/reject organization UPI IDs and QR codes.
 *  2. Donor Payment Verification — verify/reject donor-submitted UPI payment references.
 */

import {
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileCheck2,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { div } from "motion/react-m";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { ProtectedImage, openAuthorizedUrl } from "@/components/dashboard/ProtectedImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatNotificationFullDateTime } from "@/lib/notification-utils";
import {
  adminApproveOrganizationUpi,
  adminListPayments,
  adminListUpiOrganizations,
  adminRejectOrganizationUpi,
  adminRejectPayment,
  adminVerifyPayment,
} from "@/lib/workflow-api";
import type { AdminUpiOrganization, PaymentRecordView } from "@/types/workflow";

const m = { div };

const UPI_STATUS_TABS = [
  { value: "pending_approval", label: "Pending approval", ariaLabel: "Pending approval" },
  { value: "approved", label: "Approved", ariaLabel: "Approved" },
  { value: "rejected", label: "Rejected", ariaLabel: "Rejected UPI setups" },
] as const;

const PAYMENT_STATUS_TABS = [
  { value: "submitted_unverified", label: "Pending verification" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
] as const;

export function AdminPaymentsPage() {
  const [searchParams] = useSearchParams();
  const focusUpiSection = searchParams.get("tab") === "upi";
  const upiSectionRef = useRef<HTMLElement>(null);

  // --------------------------------------------------- Organization UPI Setup state
  const [upiOrgs, setUpiOrgs] = useState<AdminUpiOrganization[] | null>(null);
  const [upiStatus, setUpiStatus] = useState<string>("pending_approval");
  const [upiError, setUpiError] = useState<string | null>(null);
  const [upiRejectTarget, setUpiRejectTarget] = useState<AdminUpiOrganization | null>(null);
  const [upiRejectReason, setUpiRejectReason] = useState("");
  const [upiRejectError, setUpiRejectError] = useState<string | null>(null);
  const [upiBusyId, setUpiBusyId] = useState<string | null>(null);

  // ------------------------------------------------ Donor Payment Verification state
  const [payments, setPayments] = useState<PaymentRecordView[] | null>(null);
  const [status, setStatus] = useState("submitted_unverified");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecordView | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadUpi = useCallback(() => {
    if (typeof adminListUpiOrganizations !== "function") {
      setUpiOrgs([]);
      return;
    }
    setUpiError(null);
    adminListUpiOrganizations(upiStatus || undefined)
      .then((items) => setUpiOrgs(Array.isArray(items) ? items : []))
      .catch(() => setUpiError("Could not load organization UPI setups."));
  }, [upiStatus]);

  const loadPayments = useCallback(() => {
    setError(null);
    adminListPayments({ status: status || undefined })
      .then((page) => setPayments(page.items))
      .catch(() => setError("Could not load the payment queue."));
  }, [status]);

  useEffect(loadUpi, [loadUpi]);
  useEffect(loadPayments, [loadPayments]);

  useEffect(() => {
    if (focusUpiSection && typeof upiSectionRef.current?.scrollIntoView === "function") {
      upiSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [focusUpiSection]);

  const refreshAll = () => {
    loadUpi();
    loadPayments();
  };

  // -------------------------------------------------- Organization UPI review actions
  const approveUpi = async (org: AdminUpiOrganization) => {
    if (upiBusyId) return;
    setUpiBusyId(org.id);
    try {
      await adminApproveOrganizationUpi(org.id);
      setUpiOrgs((current) =>
        current ? current.filter((item) => item.id !== org.id) : current,
      );
      toast.success(`UPI setup approved for ${org.name}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not approve UPI setup.");
    } finally {
      setUpiBusyId(null);
    }
  };

  const rejectUpi = async () => {
    if (!upiRejectTarget || upiBusyId) return;
    if (upiRejectReason.trim().length < 3) {
      setUpiRejectError("A reason (at least 3 characters) is required to reject UPI details.");
      return;
    }
    setUpiBusyId(upiRejectTarget.id);
    try {
      await adminRejectOrganizationUpi(upiRejectTarget.id, upiRejectReason.trim());
      setUpiOrgs((current) =>
        current ? current.filter((item) => item.id !== upiRejectTarget.id) : current,
      );
      toast.success(`UPI setup rejected for ${upiRejectTarget.name}.`);
      setUpiRejectTarget(null);
      setUpiRejectReason("");
      setUpiRejectError(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not reject UPI setup.");
    } finally {
      setUpiBusyId(null);
    }
  };

  // --------------------------------------------------- Donor payment review actions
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
      <div className="flex flex-col gap-8">
        <PageHeader
          eyebrow="Manual audit queue"
          title="Payment verification"
          description="Review organization UPI setup details before donors see them, and audit donor-submitted UPI payment references."
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refreshAll}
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

        {/* ================================================================
            SECTION 1 — Organization UPI Setup Verification
           ================================================================ */}
        <section
          ref={upiSectionRef}
          id="org-upi-setup"
          aria-labelledby="org-upi-setup-heading"
          className={`flex flex-col gap-4 rounded-3xl border bg-white/75 p-5 shadow-sm transition-shadow ${
            focusUpiSection
              ? "border-[#16A085] ring-2 ring-[#16A085]/25"
              : "border-[#0B4035]/15"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="org-upi-setup-heading"
                  className="flex items-center gap-2 text-lg font-bold text-[#071E1A]"
                >
                  <QrCode className="h-5 w-5 text-[#16A085]" aria-hidden />
                  Organization UPI Setup
                </h2>
                {upiStatus === "pending_approval" && upiOrgs && upiOrgs.length > 0 && (
                  <Badge variant="warning">{upiOrgs.length} pending</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-[#0B4035]/75">
                Approve or reject verified organizations' UPI IDs and QR codes before donors
                can view them for contributions.
              </p>
            </div>
          </div>

          <Card className="border-[#0B4035]/12 bg-white shadow-sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <div
                role="tablist"
                aria-label="Filter organization UPI setups by status"
                className="flex flex-wrap gap-1.5"
              >
                {UPI_STATUS_TABS.map((tab) => {
                  const active = upiStatus === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-label={tab.ariaLabel}
                      aria-selected={active}
                      onClick={() => setUpiStatus(tab.value)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#071E1A] text-[#F5F0E5]"
                          : "border border-[#0B4035]/15 bg-[#F5F0E5]/45 text-[#0B4035] hover:bg-[#0B4035]/10"
                      }`}
                    >
                      {tab.value === "pending_approval" && (
                        <Clock className="h-3 w-3" aria-hidden />
                      )}
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {upiError && <ErrorBanner message={upiError} onRetry={loadUpi} />}

          {!upiOrgs && !upiError && <LoadingSkeleton rows={2} />}

          {upiOrgs && upiOrgs.length === 0 && (
            <EmptyState
              icon={QrCode}
              description="No organization UPI setups with this status."
            />
          )}

          {upiOrgs &&
            upiOrgs.map((org, index) => {
              const qrUrl = org.qr_url ?? `/api/payments/upi/organizations/${org.id}/qr`;
              const rowBusy = upiBusyId === org.id;
              return (
                <m.div
                  key={org.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: index * 0.03, ease: DASHBOARD_EASE }}
                >
                  <Card
                    className={`overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm ${
                      org.upi_status === "pending_approval"
                        ? "border-l-4 border-l-[#16A085]"
                        : ""
                    }`}
                  >
                    <CardContent className="flex flex-col gap-4 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Building2 className="h-4 w-4 shrink-0 text-[#16A085]" aria-hidden />
                            <Link
                              to={`/admin/organizations/${org.id}`}
                              className="text-sm font-bold text-[#071E1A] hover:text-[#16A085] hover:underline"
                            >
                              {org.name}
                            </Link>
                            {org.org_type && (
                              <Badge variant="muted" className="text-[10px] uppercase">
                                {org.org_type}
                              </Badge>
                            )}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-[#071E1A] px-2.5 py-1 font-mono text-xs font-semibold text-[#F1B84B]">
                              {org.upi_id ?? "—"}
                            </span>
                            {org.submitted_at && (
                              <span className="text-xs text-[#0B4035]/75">
                                Updated {formatNotificationFullDateTime(org.submitted_at)}
                              </span>
                            )}
                          </div>

                          {(org.representative_name || org.contact_email) && (
                            <p className="mt-1.5 text-xs text-[#0B4035]/75">
                              {[org.representative_name, org.contact_email]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </div>

                        <StatusBadge status={org.upi_status} />
                      </div>

                      {org.upi_status === "rejected" && org.rejection_reason && (
                        <p className="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                          Reason: {org.rejection_reason}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#0B4035]/10 pt-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {org.has_qr ? (
                            <>
                              <ProtectedImage
                                src={qrUrl}
                                alt={`${org.name} UPI QR code`}
                                className="h-14 w-14 rounded-xl border border-[#0B4035]/15 object-cover"
                                placeholderClassName="h-14 w-14 rounded-xl border border-[#0B4035]/10"
                                fallback={null}
                              />
                              <a
                                href={qrUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(event) => {
                                  event.preventDefault();
                                  void openAuthorizedUrl(qrUrl).then((ok) => {
                                    if (!ok) toast.error("Could not open UPI QR image.");
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4035] hover:text-[#16A085] hover:underline"
                              >
                                <QrCode className="h-4 w-4 text-[#16A085]" aria-hidden />
                                View QR image (authorized)
                                <ExternalLink className="h-3 w-3" aria-hidden />
                              </a>
                            </>
                          ) : (
                            <span className="text-xs text-[#0B4035]/65">
                              No QR image uploaded (UPI ID only)
                            </span>
                          )}
                        </div>

                        {org.upi_status === "pending_approval" && (
                          <div className="flex flex-wrap gap-2.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => approveUpi(org)}
                              disabled={rowBusy || upiBusyId !== null}
                              className="bg-[#0B4035] text-white hover:bg-[#071E1A]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                              {rowBusy ? "Approving…" : "Approve UPI"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                setUpiRejectReason("");
                                setUpiRejectError(null);
                                setUpiRejectTarget(org);
                              }}
                              disabled={upiBusyId !== null}
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden />
                              Reject UPI
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </m.div>
              );
            })}
        </section>

        {/* ================================================================
            SECTION 2 — Donor Payment Verification
           ================================================================ */}
        <section
          id="donor-payment-verification"
          aria-labelledby="donor-payment-verification-heading"
          className="flex flex-col gap-4"
        >
          <Card className="border-[#0B4035]/12 bg-white shadow-sm">
            <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
              <CardTitle
                id="donor-payment-verification-heading"
                className="flex items-center gap-2 text-lg font-bold text-[#071E1A]"
              >
                <CreditCard className="h-5 w-5 text-[#16A085]" aria-hidden />
                Donor Payment Verification
              </CardTitle>
              <CardDescription className="text-[#0B4035]/75">
                Inspect donor-submitted UPI transaction references and authorized receipts
                before marking entries verified or rejected.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Filter payments by status"
                className="flex flex-wrap gap-1.5"
              >
                {PAYMENT_STATUS_TABS.map((tab) => {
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

          {error && <ErrorBanner message={error} onRetry={loadPayments} />}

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
        </section>

        {/* Organization UPI reject dialog */}
        <Dialog
          open={upiRejectTarget !== null}
          onOpenChange={(open) => {
            if (!open) setUpiRejectTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject organization UPI setup?</DialogTitle>
              <DialogDescription>
                {upiRejectTarget?.name} will be notified with your reason so they can correct
                and resubmit their UPI ID or QR image.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="upi-reject-reason">UPI rejection reason</Label>
              <Textarea
                id="upi-reject-reason"
                aria-label="UPI rejection reason"
                placeholder="e.g. UPI handle does not match the registered organization name"
                value={upiRejectReason}
                onChange={(event) => {
                  setUpiRejectReason(event.target.value);
                  if (upiRejectError) setUpiRejectError(null);
                }}
              />
              {upiRejectError && (
                <p className="text-sm font-medium text-destructive">{upiRejectError}</p>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setUpiRejectTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={rejectUpi}
                disabled={upiBusyId !== null}
              >
                {upiBusyId !== null ? "Rejecting…" : "Confirm UPI rejection"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Donor payment reject dialog */}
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
