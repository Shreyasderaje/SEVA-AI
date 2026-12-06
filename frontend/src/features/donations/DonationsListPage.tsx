/** Donor donation history: search, filters, pagination — all server-side. */

import { PackageOpen, Plus, Search, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import {
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/DashboardPrimitives";
import { ProtectedImage } from "@/components/dashboard/ProtectedImage";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { Input } from "@/components/ui/input";
import { listCategories, listMyDonations } from "@/lib/donation-api";
import type { DonationCategory, DonationSummary, Page } from "@/types/donations";

const STATUSES = [
  "pending",
  "offered",
  "accepted",
  "pickup_scheduled",
  "picked_up",
  "completed",
  "cancelled",
];

export function DonationsListPage() {
  const [pageData, setPageData] = useState<Page<DonationSummary> | null>(null);
  const [categories, setCategories] = useState<DonationCategory[]>([]);
  const [status, setStatus] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [query, setQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    setError(null);
    listMyDonations({
      page,
      page_size: 10,
      status: status || undefined,
      category_id: categoryId || undefined,
      q: query || undefined,
      date_from: dateFrom || undefined,
    })
      .then(setPageData)
      .catch(() => setError("Could not load your donations. Please try again."));
  }, [page, status, categoryId, query, dateFrom]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
  };

  const hasFilters = Boolean(query || status || categoryId || dateFrom);
  const clearFilters = () => {
    setQuery("");
    setStatus("");
    setCategoryId("");
    setDateFrom("");
    setPage(1);
  };

  const totalPages = pageData
    ? Math.max(1, Math.ceil(pageData.total / pageData.page_size))
    : 1;

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="Donation history"
          title="My donations"
          description="Search, filter by status or category, and inspect matching and pickup progress."
          actions={
            <Button
              asChild
              className="min-h-[44px] rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
            >
              <Link to="/donations/new">
                <Plus className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                Create donation
              </Link>
            </Button>
          }
        />

        <Card className="border-[#0B4035]/12 bg-white shadow-sm">
          <CardContent className="p-4">
            <form
              onSubmit={onSubmit}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div className="relative lg:col-span-2">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/55"
                  aria-hidden="true"
                />
                <Input
                  className="h-10 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35 pl-9 focus-visible:ring-[#16A085]"
                  placeholder="Search by title…"
                  aria-label="Search donations by title"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35"
              >
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace("_", " ")}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by category"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35"
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.display_name}
                  </option>
                ))}
              </Select>
              <Input
                type="date"
                aria-label="Created from"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/35"
              />
            </form>
            {hasFilters && (
              <div className="mt-3 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="text-xs text-[#0B4035]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear filters
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {error && <ErrorBanner message={error} onRetry={() => setPage(1)} />}

        {!pageData && !error && <LoadingSkeleton rows={4} />}

        {pageData && pageData.items.length === 0 && (
          <EmptyState
            icon={PackageOpen}
            title="No donations match these filters"
            description="Try adjusting your search or filters, or list a new donation."
            action={
              <Button
                asChild
                size="sm"
                className="rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
              >
                <Link to="/donations/new">Create a donation</Link>
              </Button>
            }
          />
        )}

        {pageData && pageData.items.length > 0 && (
          <Card className="overflow-hidden border-[#0B4035]/12 bg-white shadow-sm">
            <CardContent className="p-0">
              <div className="hidden bg-[#071E1A]/[0.03] text-xs font-semibold uppercase tracking-wider text-[#0B4035]/70 md:grid md:grid-cols-[1fr_160px_120px_130px] md:gap-3 md:border-b md:border-[#0B4035]/10 md:px-5 md:py-3">
                <span>Donation</span>
                <span>Category</span>
                <span>Created</span>
                <span>Status</span>
              </div>
              <ul className="divide-y divide-[#0B4035]/10">
                {pageData.items.map((donation) => (
                  <li
                    key={donation.id}
                    className="grid gap-2.5 px-4 py-4 transition-colors hover:bg-[#F5F0E5]/45 sm:px-5 md:grid-cols-[1fr_160px_120px_130px] md:items-center md:gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <ProtectedImage
                        src={donation.primary_image_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-xl border border-[#0B4035]/15 object-cover"
                        placeholderClassName="h-11 w-11 shrink-0 rounded-xl border border-[#0B4035]/10"
                        fallback={
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#0B4035]/10 bg-[#F5F0E5] text-[#0B4035]/60"
                            aria-hidden="true"
                          >
                            <PackageOpen className="h-5 w-5" />
                          </div>
                        }
                      />
                      <div className="min-w-0">
                        <Link
                          to={`/donations/${donation.id}`}
                          className="font-semibold text-[#071E1A] hover:text-[#16A085] hover:underline"
                        >
                          {donation.title}
                        </Link>
                        <p className="truncate text-xs text-[#0B4035]/75">
                          {donation.reference} · {donation.quantity}{" "}
                          {donation.unit}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm text-[#0B4035]/85">
                      {donation.category_display_name}
                      {donation.subcategory_display_name
                        ? ` · ${donation.subcategory_display_name}`
                        : ""}
                    </span>
                    <span className="text-sm text-[#0B4035]/75">
                      {new Date(donation.created_at).toLocaleDateString()}
                    </span>
                    <div>
                      <StatusBadge status={donation.status} />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {pageData && pageData.total > pageData.page_size && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-[#0B4035]/75">
              Page {pageData.page} of {totalPages} · {pageData.total} donations
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="min-h-[40px] rounded-xl border-[#0B4035]/20 bg-white"
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-[40px] rounded-xl border-[#0B4035]/20 bg-white"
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
