/** Admin: organization applications list (M3). */

import { ArrowRight, BarChart3, Building2, Clock, Search, X } from "lucide-react";
import { div } from "motion/react-m";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { adminListOrganizations } from "@/lib/organization-api";
import type { Page } from "@/types/donations";
import type { AdminOrganizationListItem } from "@/types/organizations";

const m = { div };

const QUICK_STATUS_FILTERS = [
  { value: "pending_verification", label: "Pending verification" },
  { value: "", label: "All statuses" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
] as const;

export function AdminOrgListPage() {
  const [pageData, setPageData] = useState<Page<AdminOrganizationListItem> | null>(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    adminListOrganizations({ status: status || undefined, q: search || undefined, page })
      .then(setPageData)
      .catch(() => setError("Could not load organizations."));
  }, [page, status, search]);

  const totalPages = pageData
    ? Math.max(1, Math.ceil(pageData.total / pageData.page_size))
    : 1;
  const hasFilters = status !== "" || search.trim() !== "";

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="Verification queue"
          title="Organizations"
          description="Review NGO and ashram applications, prioritize pending verifications, and inspect authorization documents."
          actions={
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
            >
              <Link to="/admin">
                <BarChart3 className="h-4 w-4 text-[#16A085]" aria-hidden />
                Analytics
              </Link>
            </Button>
          }
        />

        {/* Priority tabs + search + select toolbar */}
        <Card className="border-[#0B4035]/12 bg-white shadow-sm">
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Quick status filters"
                className="flex flex-wrap gap-1.5"
              >
                {QUICK_STATUS_FILTERS.map((item) => {
                  const active = status === item.value;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setStatus(item.value);
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#071E1A] text-[#F5F0E5]"
                          : item.value === "pending_verification"
                            ? "border border-[#F1B84B]/55 bg-[#F1B84B]/18 text-[#071E1A] hover:bg-[#F1B84B]/30"
                            : "border border-[#0B4035]/15 bg-[#F5F0E5]/45 text-[#0B4035] hover:bg-[#0B4035]/10"
                      }`}
                    >
                      {item.value === "pending_verification" && (
                        <Clock className="h-3 w-3" aria-hidden />
                      )}
                      {item.label}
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
                    placeholder="Search organizations…"
                    aria-label="Search organizations"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    className="h-9 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 pl-9 text-xs"
                  />
                </div>
                <Select
                  aria-label="Filter by verification status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 text-xs sm:w-48"
                >
                  <option value="">All statuses</option>
                  <option value="pending_verification">Pending verification</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </Select>
                {hasFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStatus("");
                      setSearch("");
                      setPage(1);
                    }}
                    className="text-xs text-[#0B4035]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {error && <ErrorBanner message={error} onRetry={() => setPage(1)} />}

        {!pageData && !error && <LoadingSkeleton rows={4} />}

        {pageData && pageData.items.length === 0 && (
          <EmptyState
            icon={Building2}
            description="No organizations match this filter."
          />
        )}

        {pageData && pageData.items.length > 0 && (
          <m.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: DASHBOARD_EASE }}
          >
            <Card className="overflow-hidden rounded-2xl border-[#0B4035]/12 bg-white shadow-sm">
              <CardContent className="p-0">
                <div className="hidden bg-[#071E1A]/[0.03] text-xs font-semibold uppercase tracking-wider text-[#0B4035]/70 md:grid md:grid-cols-[1fr_140px_180px_110px] md:gap-3 md:border-b md:border-[#0B4035]/10 md:px-5 md:py-3">
                  <span>Organization</span>
                  <span>Applied</span>
                  <span>Verification</span>
                  <span className="text-right">Action</span>
                </div>
                <ul className="divide-y divide-[#0B4035]/10">
                  {pageData.items.map((org) => {
                    const isPending = org.verification_status === "pending_verification";
                    return (
                      <li
                        key={org.id}
                        className={`relative grid gap-2.5 px-4 py-4 transition-colors hover:bg-[#F5F0E5]/45 sm:px-5 md:grid-cols-[1fr_140px_180px_110px] md:items-center md:gap-3 ${
                          isPending ? "border-l-4 border-l-[#F1B84B] bg-[#F1B84B]/[0.04]" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/admin/organizations/${org.id}`}
                              className="font-semibold text-[#071E1A] hover:text-[#16A085] hover:underline"
                            >
                              {org.name}
                            </Link>
                            {org.is_demo && (
                              <Badge variant="warning" className="text-[10px]">
                                DEMO
                              </Badge>
                            )}
                            {isPending && (
                              <span className="rounded-full bg-[#F1B84B]/20 px-2 py-0.5 text-[10px] font-semibold text-[#071E1A]">
                                Priority review
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs capitalize text-[#0B4035]/75">
                            {org.org_type ?? "organization"}
                          </p>
                        </div>
                        <span className="text-sm text-[#0B4035]/75">
                          {new Date(org.created_at).toLocaleDateString()}
                        </span>
                        <div>
                          <StatusBadge status={org.verification_status} />
                        </div>
                        <div className="flex md:justify-end">
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
                          >
                            <Link to={`/admin/organizations/${org.id}`}>
                              Review
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                            </Link>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          </m.div>
        )}

        {pageData && pageData.total > pageData.page_size && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0B4035]/12 bg-white px-5 py-3 text-sm shadow-sm">
            <span className="text-[#0B4035]/75">
              Page {pageData.page} of {totalPages} · {pageData.total} organizations
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="border-[#0B4035]/20 bg-white text-[#071E1A]"
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="border-[#0B4035]/20 bg-white text-[#071E1A]"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </DashboardMotionRoot>
  );
}
