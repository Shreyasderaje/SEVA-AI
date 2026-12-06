/** Admin: organization application review — document, approve/reject/suspend. */

import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { div } from "motion/react-m";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { openAuthorizedUrl } from "@/components/dashboard/ProtectedImage";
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
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import {
  adminGetOrganization,
  adminRejectOrganization,
  adminSuspendOrganization,
  adminVerifyOrganization,
} from "@/lib/organization-api";
import type { AdminOrganizationDetail } from "@/types/organizations";

const m = { div };
type Decision = "verify" | "reject" | "suspend";

export function AdminOrgDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [organization, setOrganization] = useState<AdminOrganizationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Decision | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    adminGetOrganization(id)
      .then(setOrganization)
      .catch(() => setError("Organization not found."));
  }, [id]);

  if (error) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto flex max-w-xl flex-col gap-4">
          <ErrorBanner message={error} />
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-fit border-[#0B4035]/20 bg-white text-[#071E1A]"
          >
            <Link to="/admin/organizations">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to organizations
            </Link>
          </Button>
        </div>
      </DashboardMotionRoot>
    );
  }

  if (!organization) {
    return (
      <DashboardMotionRoot>
        <div className="mx-auto max-w-5xl">
          <LoadingSkeleton rows={4} />
        </div>
      </DashboardMotionRoot>
    );
  }

  const submit = async () => {
    if (!id) return;
    if (dialog !== "verify" && reason.trim().length < 3) {
      setReasonError("A reason is required for rejection or suspension.");
      return;
    }
    setBusy(true);
    try {
      const updated =
        dialog === "verify"
          ? await adminVerifyOrganization(id)
          : dialog === "reject"
            ? await adminRejectOrganization(id, reason.trim())
            : await adminSuspendOrganization(id, reason.trim());
      setOrganization((prev) =>
        prev
          ? {
              ...prev,
              ...updated,
              document_id:
                ("document_id" in updated ? updated.document_id : null) ??
                prev.document_id,
              document_url:
                ("document_url" in updated ? updated.document_url : null) ??
                prev.document_url,
            }
          : updated,
      );
      toast.success(`Organization ${updated.verification_status.replace("_", " ")}`);
      setDialog(null);
      setReason("");
      setReasonError(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Decision failed.");
    } finally {
      setBusy(false);
    }
  };

  const openDecision = (decision: Decision) => {
    setReason("");
    setReasonError(null);
    setDialog(decision);
  };

  return (
    <DashboardMotionRoot>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <PageHeader
          eyebrow="Organization application"
          title={organization.name}
          description={`${organization.org_type ?? "Organization"} · Applied ${new Date(organization.created_at).toLocaleString()}`}
          actions={
            <>
              <StatusBadge status={organization.verification_status} />
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
              >
                <Link to="/admin/organizations">
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  All organizations
                </Link>
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Application Details & Document */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <Building2 className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Application details
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col divide-y divide-[#0B4035]/10 pt-2 text-sm">
                  <Row label="Type">{organization.org_type ?? "—"}</Row>
                  <Row label="Description">{organization.description ?? "—"}</Row>
                  <Row label="Address">{organization.address ?? "—"}</Row>
                  <Row label="Contact email">{organization.contact_email ?? "—"}</Row>
                  <Row label="Contact phone">{organization.contact_phone ?? "—"}</Row>
                  <Row label="Representative">{organization.representative_name ?? "—"}</Row>
                  <Row label="Coordinates">
                    {organization.latitude != null
                      ? `${organization.latitude.toFixed(5)}, ${organization.longitude?.toFixed(5)} (stored with consent)`
                      : "Not provided"}
                  </Row>
                  <Row label="Applied">{new Date(organization.created_at).toLocaleString()}</Row>
                  {organization.rejection_reason && (
                    <Row label="Previous reason">
                      <span className="font-medium text-destructive">
                        {organization.rejection_reason}
                      </span>
                    </Row>
                  )}
                </CardContent>
              </Card>
            </m.div>

            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.05, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <FileText className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Verification document
                  </CardTitle>
                  <CardDescription className="text-[#0B4035]/75">
                    Accessible only to admins and the owning organization — never public.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5">
                  {organization.document_url ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#16A085]/25 bg-[#F5F0E5]/55 p-4">
                      <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0B4035]">
                        <Lock className="h-3.5 w-3.5 text-[#16A085]" aria-hidden />
                        Protected document record
                      </span>
                      <a
                        href={organization.document_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => {
                          event.preventDefault();
                          void openAuthorizedUrl(organization.document_url!).then((ok) => {
                            if (!ok) {
                              toast.error("Could not open verification document.");
                            }
                          });
                        }}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#071E1A] px-3.5 py-2 text-xs font-semibold text-[#F5F0E5] transition-colors hover:bg-[#0B4035]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#F1B84B]" aria-hidden />
                        Open document (authorized link)
                        <ExternalLink className="h-3 w-3 opacity-80" aria-hidden />
                      </a>
                    </div>
                  ) : (
                    <p className="text-sm text-[#0B4035]/70">No document on file.</p>
                  )}
                </CardContent>
              </Card>
            </m.div>
          </div>

          {/* Decision Panel */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <m.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.08, ease: DASHBOARD_EASE }}
            >
              <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
                <CardHeader className="border-b border-[#0B4035]/10 bg-[#071E1A] pb-4 text-[#F5F0E5]">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#F5F0E5]">
                    <ShieldCheck className="h-4 w-4 text-[#F1B84B]" aria-hidden />
                    Verification decision
                  </CardTitle>
                  <CardDescription className="text-[#D2D8D2]">
                    Only admins can change verification status; every decision is recorded
                    in the audit log.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-5 pt-5">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#0B4035]/70">
                      Positive verification
                    </p>
                    <Button
                      onClick={() => openDecision("verify")}
                      className="w-full justify-center bg-[#0B4035] text-white hover:bg-[#071E1A]"
                    >
                      <CheckCircle2 aria-hidden /> Approve
                    </Button>
                  </div>

                  <div className="space-y-2.5 border-t border-[#0B4035]/10 pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-destructive">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                      Restrictive actions (reason required)
                    </p>
                    <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col">
                      <Button
                        variant="destructive"
                        onClick={() => openDecision("reject")}
                        className="w-full justify-center"
                      >
                        <XCircle aria-hidden /> Reject
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => openDecision("suspend")}
                        className="w-full justify-center border-destructive/40 bg-white text-destructive hover:bg-destructive/10"
                      >
                        Suspend
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </m.div>
          </div>
        </div>

        <Dialog
          open={dialog !== null}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {dialog === "verify"
                  ? "Approve this organization?"
                  : dialog === "reject"
                    ? "Reject this organization?"
                    : "Suspend this organization?"}
              </DialogTitle>
              <DialogDescription>
                {dialog === "verify"
                  ? `${organization.name} will be verified and can publish needs and receive matches.`
                  : `${organization.name} will be marked ${dialog}. A clear reason is required and shown to the organization.`}
              </DialogDescription>
            </DialogHeader>
            {dialog !== null && dialog !== "verify" && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason"
                  aria-invalid={Boolean(reasonError)}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
                {reasonError && <p className="text-sm font-medium text-destructive">{reasonError}</p>}
              </div>
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                variant={dialog === "verify" ? "default" : "destructive"}
                onClick={submit}
                disabled={busy}
                className={
                  dialog === "verify"
                    ? "bg-[#071E1A] text-white hover:bg-[#0B4035]"
                    : undefined
                }
              >
                {busy ? "Working…" : "Confirm"}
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
