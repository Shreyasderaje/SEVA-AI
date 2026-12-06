/** Organization UPI payment setup (M4 §9) — pending admin approval. */

import {
  CheckCircle2,
  Clock,
  CreditCard,
  QrCode,
  ShieldCheck,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { div } from "motion/react-m";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
} from "@/components/dashboard/DashboardPrimitives";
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
import { getUpiSetup, submitUpiSetup } from "@/lib/workflow-api";
import type { UpiSetupStatus } from "@/types/workflow";

const m = { div };

const STATUS_BADGES: Record<
  string,
  { variant: "warning" | "success" | "destructive" | "muted"; label: string }
> = {
  none: { variant: "muted", label: "Not configured" },
  pending_approval: { variant: "warning", label: "Pending admin approval" },
  approved: { variant: "success", label: "Approved — visible to donors" },
  rejected: { variant: "destructive", label: "Rejected" },
};

const APPROVAL_STEPS = [
  { key: "submit", label: "Submit UPI & QR", icon: UploadCloud },
  { key: "review", label: "Admin approval", icon: Clock },
  { key: "live", label: "Visible to donors", icon: ShieldCheck },
] as const;

export function OrgPaymentsPage() {
  const [status, setStatus] = useState<UpiSetupStatus | null>(null);
  const [upiId, setUpiId] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    getUpiSetup()
      .then((data) => {
        setStatus(data);
        setUpiId(data.upi_id ?? "");
      })
      .catch(() => setStatus({ upi_id: null, upi_status: "none", has_qr: false }));
  }, []);

  useEffect(load, [load]);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const updated = await submitUpiSetup(upiId.trim(), qrFile ?? undefined);
      setStatus(updated);
      setQrFile(null);
      toast.success("Payment details submitted for admin approval.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit payment details.");
    } finally {
      setBusy(false);
    }
  };

  const upiState = status?.upi_status ?? "none";
  const badge = STATUS_BADGES[upiState] ?? STATUS_BADGES.none;
  const activeStep =
    upiState === "approved"
      ? 2
      : upiState === "pending_approval" || upiState === "rejected"
        ? 1
        : 0;
  const progressPct =
    upiState === "approved" ? 100 : upiState === "pending_approval" ? 66 : upiState === "rejected" ? 50 : 15;

  return (
    <DashboardMotionRoot>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <PageHeader
          eyebrow="Direct donor support"
          title="Payment setup (UPI)"
          description="Donors pay in their own UPI app — SEVA-AI never processes payments. Your details are shown to donors only after an admin approves them."
        />

        {!status && <LoadingSkeleton rows={2} />}

        {status && (
          <m.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
                    <CreditCard className="h-4 w-4 text-[#16A085]" aria-hidden />
                    Approval status
                  </CardTitle>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B4035]/12">
                  <m.div
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPct}%` }}
                    transition={{ duration: 0.4, ease: DASHBOARD_EASE }}
                    className={`h-full rounded-full ${
                      upiState === "rejected" ? "bg-destructive/80" : "bg-[#16A085]"
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {APPROVAL_STEPS.map((step, idx) => {
                    const isRejectedStep = upiState === "rejected" && idx === 1;
                    const done = !isRejectedStep && idx <= activeStep && upiState !== "none";
                    const current = idx === activeStep;
                    const Icon = isRejectedStep
                      ? XCircle
                      : upiState === "approved" && idx === 2
                        ? CheckCircle2
                        : step.icon;
                    return (
                      <div
                        key={step.key}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                          isRejectedStep
                            ? "border-destructive/35 bg-destructive/10 font-semibold text-destructive"
                            : current && upiState !== "none"
                              ? "border-[#071E1A] bg-[#071E1A] font-semibold text-[#F5F0E5]"
                              : done
                                ? "border-[#16A085]/30 bg-[#16A085]/10 font-medium text-[#071E1A]"
                                : "border-[#0B4035]/10 bg-[#F5F0E5]/40 text-[#0B4035]/65"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span>{step.label}</span>
                      </div>
                    );
                  })}
                </div>

                {status.upi_status === "rejected" && status.rejection_reason && (
                  <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm font-medium text-destructive">
                    Reason: {status.rejection_reason}
                  </p>
                )}

                {status.has_qr && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4035]/80">
                    <QrCode className="h-3.5 w-3.5 text-[#16A085]" aria-hidden />
                    A QR image is currently attached to your UPI setup.
                  </p>
                )}
              </CardContent>
            </Card>
          </m.div>
        )}

        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05, ease: DASHBOARD_EASE }}
        >
          <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
            <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
              <CardTitle className="text-base font-bold text-[#071E1A]">
                Your UPI details
              </CardTitle>
              <CardDescription className="text-[#0B4035]/75">
                Re-submitting replaces the current details and resets approval to
                pending.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-5">
              <div className="rounded-xl border border-[#16A085]/25 bg-[#071E1A] p-4 text-xs leading-relaxed text-[#D2D8D2]">
                SEVA-AI never processes payments or holds funds. Donors transfer directly
                in their own UPI app and submit a transaction reference for manual admin
                verification.
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="upi_id" className="text-[#071E1A]">UPI ID</Label>
                <Input
                  id="upi_id"
                  placeholder="organization@bank"
                  value={upiId}
                  onChange={(event) => setUpiId(event.target.value)}
                  aria-invalid={Boolean(error)}
                  className="border-[#0B4035]/20 bg-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="qr_image" className="text-[#071E1A]">QR image (optional)</Label>
                <input
                  id="qr_image"
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/jpeg,image/png"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = "";
                    setQrFile(file);
                  }}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="border-[#0B4035]/25 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                  >
                    <QrCode className="h-4 w-4 text-[#16A085]" aria-hidden />
                    {qrFile ? qrFile.name : "Choose QR image (JPEG/PNG)"}
                  </Button>
                </div>
              </div>

              {error && <ErrorBanner message={error} />}

              <div className="pt-1">
                <Button
                  onClick={submit}
                  disabled={busy}
                  className="bg-[#071E1A] text-white hover:bg-[#0B4035]"
                >
                  {busy ? "Submitting…" : "Submit for approval"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </m.div>
      </div>
    </DashboardMotionRoot>
  );
}
