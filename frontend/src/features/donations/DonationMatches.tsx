/** Explainable match list for a donation (M3) — factors, reasons, distance. */

import { MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import {
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/dashboard/DashboardPrimitives";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import type { MatchResult } from "@/types/needs";

const FACTOR_LABELS: Record<string, string> = {
  compatibility: "Category compatibility",
  urgency: "Need urgency",
  distance: "Distance",
  quantity_fit: "Quantity fit",
  timeliness: "Required-by timing",
};

const EXCLUSION_LABELS: Record<string, string> = {
  organization_not_verified: "unverified organizations",
  no_active_need: "no active need",
  need_not_active: "inactive needs",
  need_fully_funded: "fully fulfilled needs",
  category_incompatible: "incompatible need categories",
  outside_service_radius: "outside the service radius",
};

export function DonationMatches({ donationId }: { donationId: string }) {
  const [result, setResult] = useState<MatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<MatchResult>(`/api/donations/${donationId}/matches`)
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the matching results.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [donationId]);

  if (loading) {
    return (
      <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
        <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
            <Sparkles className="h-4 w-4 text-[#16A085]" aria-hidden />
            Recommended organizations
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          <LoadingSkeleton rows={2} />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return <ErrorBanner message={error} />;
  }

  return (
    <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
      <CardHeader className="border-b border-[#0B4035]/10 bg-[#F5F0E5]/45 pb-4">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-[#071E1A]">
          <Sparkles className="h-4 w-4 text-[#16A085]" aria-hidden /> Recommended
          organizations
        </CardTitle>
        <CardDescription className="text-[#0B4035]/75">
          Rule-based, explainable matching — never machine learning. Scores combine
          compatibility, urgency, distance, quantity fit, and timing.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pt-5">
        {result && result.eligible.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#0B4035]/20 bg-[#F5F0E5]/55 p-4 text-sm text-[#0B4035]/80">
            <p className="font-semibold text-[#071E1A]">
              No eligible organizations right now.
            </p>
            <p className="mt-1">
              No verified organization currently has an active, compatible need with
              remaining quantity in your area.
              {result.excluded.length > 0 &&
                ` Considered and excluded: ${result.excluded
                  .map(
                    (entry) =>
                      `${entry.count} ${EXCLUSION_LABELS[entry.reason_code] ?? entry.reason_code}`,
                  )
                  .join(", ")}.`}
            </p>
          </div>
        )}

        {result?.eligible.map((candidate) => (
          <div
            key={candidate.need_id}
            className="rounded-xl border border-[#0B4035]/12 bg-[#F5F0E5]/25 p-4 transition-colors hover:border-[#16A085]/35"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-semibold text-[#071E1A]">
                  <ShieldCheck className="h-4 w-4 text-[#16A085]" aria-hidden />
                  <span>{candidate.organization_name}</span>
                  <Badge variant="success" className="text-[10px]">
                    verified
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-[#0B4035]/75">
                  Need: {candidate.need_title} · {candidate.remaining_quantity}{" "}
                  {candidate.unit} remaining
                </p>
              </div>
              <div className="rounded-xl bg-[#071E1A] px-3 py-1.5 text-right text-white">
                <p className="text-lg font-bold leading-tight text-[#F1B84B]">
                  {candidate.score.toFixed(1)}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[#B9E4D5]">
                  match score
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              {Object.entries(candidate.factors).map(([name, factor]) => (
                <div
                  key={name}
                  className="rounded-lg border border-[#0B4035]/10 bg-white px-2.5 py-2"
                >
                  <p className="text-[#0B4035]/70">{FACTOR_LABELS[name] ?? name}</p>
                  <p className="mt-0.5 font-semibold text-[#071E1A]">
                    {factor.score.toFixed(2)} × {factor.weight.toFixed(2)} ={" "}
                    {factor.weighted.toFixed(2)}
                  </p>
                </div>
              ))}
            </div>

            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[#0B4035]/80">
              {candidate.reasons.map((reason) => (
                <li key={reason}>
                  {reason === "Distance could not be calculated." && (
                    <MapPin className="mr-1 inline h-3 w-3 text-[#16A085]" aria-hidden />
                  )}
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
