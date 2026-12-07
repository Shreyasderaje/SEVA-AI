/** Notification center (M4 + Stage B) — shared state, filters, pagination, safe link navigation. */

import { ArrowUpRight, Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  DashboardMotionRoot,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PageHeader,
} from "@/components/dashboard/DashboardPrimitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useOptionalAuth } from "@/features/auth/auth-context";
import {
  type NotificationFilter,
  useOptionalNotifications,
} from "@/features/notifications/notification-context";
import {
  formatNotificationFullDateTime,
  formatNotificationRelativeTime,
  resolveSafeNotificationLink,
} from "@/lib/notification-utils";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/workflow-api";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationsPageData } from "@/types/workflow";

export function NotificationsPage() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const navigate = useNavigate();
  const shared = useOptionalNotifications();

  // Standalone fallback state ONLY used when rendered outside NotificationProvider (e.g. legacy unit tests).
  const [localData, setLocalData] = useState<NotificationsPageData | null>(null);
  const [localFilter, setLocalFilter] = useState<NotificationFilter>("all");
  const [localLoading, setLocalLoading] = useState(false);
  const [localLoadingMore, setLocalLoadingMore] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localMarkingIds, setLocalMarkingIds] = useState<Set<string>>(() => new Set());
  const [localMarkingAll, setLocalMarkingAll] = useState(false);

  const loadLocal = useCallback(
    async (targetFilter: NotificationFilter = localFilter) => {
      if (shared) return;
      setLocalLoading(true);
      setLocalError(null);
      try {
        const res = await listNotifications({
          page: 1,
          page_size: 10,
          unread_only: targetFilter === "unread",
        });
        setLocalData(res);
      } catch {
        setLocalError("Could not load notifications.");
      } finally {
        setLocalLoading(false);
      }
    },
    [shared, localFilter],
  );

  useEffect(() => {
    if (!shared) {
      void loadLocal(localFilter);
    }
  }, [shared, localFilter, loadLocal]);

  const items = shared ? shared.notifications : (localData?.items ?? []);
  const total = shared ? shared.total : (localData?.total ?? 0);
  const unread = shared ? shared.unreadCount : (localData?.unread ?? 0);
  const filter = shared ? shared.filter : localFilter;
  const loading = shared
    ? shared.loading && shared.notifications.length === 0
    : localLoading && localData === null;
  const loadingMore = shared ? shared.loadingMore : localLoadingMore;
  const error = shared ? shared.error : localError;
  const hasMore = shared ? shared.hasMore : items.length < total;
  const markingIds = shared ? shared.markingIds : localMarkingIds;
  const markingAll = shared ? shared.markingAll : localMarkingAll;

  const setFilter = (next: NotificationFilter) => {
    if (shared) {
      shared.setFilter(next);
    } else {
      setLocalFilter(next);
    }
  };

  const retry = () => {
    if (shared) {
      void shared.refreshNotifications();
    } else {
      void loadLocal(localFilter);
    }
  };

  const handleLoadMore = async () => {
    if (shared) {
      await shared.loadMore();
      return;
    }
    if (!localData || localLoadingMore) return;
    setLocalLoadingMore(true);
    setLocalError(null);
    try {
      const nextPage = localData.page + 1;
      const res = await listNotifications({
        page: nextPage,
        page_size: localData.page_size,
        unread_only: localFilter === "unread",
      });
      setLocalData((current) => {
        if (!current) return res;
        const seen = new Set(current.items.map((i) => i.id));
        const merged = [...current.items];
        for (const item of res.items) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return {
          ...res,
          items: merged,
        };
      });
    } catch {
      setLocalError("Could not load more notifications.");
    } finally {
      setLocalLoadingMore(false);
    }
  };

  const markOne = async (id: string) => {
    if (shared) {
      const ok = await shared.markAsRead(id);
      if (!ok && shared.error) toast_error();
      return;
    }
    if (localMarkingIds.has(id)) return;
    setLocalMarkingIds((prev) => new Set(prev).add(id));
    try {
      await markNotificationRead(id);
      setLocalData((current) => {
        if (!current) return current;
        const target = current.items.find((n) => n.id === id);
        const decrement = target && !target.read ? 1 : 0;
        const nextItems =
          localFilter === "unread"
            ? current.items.filter((n) => n.id !== id)
            : current.items.map((n) => (n.id === id ? { ...n, read: true } : n));
        return {
          ...current,
          unread: Math.max(0, current.unread - decrement),
          total:
            localFilter === "unread"
              ? Math.max(0, current.total - decrement)
              : current.total,
          items: nextItems,
        };
      });
    } catch {
      toast_error();
    } finally {
      setLocalMarkingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const markAll = async () => {
    if (shared) {
      const ok = await shared.markAllAsRead();
      if (!ok && shared.error) toast_error();
      return;
    }
    if (localMarkingAll) return;
    setLocalMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setLocalData((current) =>
        current
          ? {
              ...current,
              unread: 0,
              total: localFilter === "unread" ? 0 : current.total,
              items:
                localFilter === "unread"
                  ? []
                  : current.items.map((n) => ({ ...n, read: true })),
            }
          : current,
      );
    } catch {
      toast_error();
    } finally {
      setLocalMarkingAll(false);
    }
  };

  const handleOpenNotification = async (notification: AppNotification) => {
    if (!notification.read) {
      await markOne(notification.id);
    }
    if (!notification.link) return;

    const resolved = resolveSafeNotificationLink(notification.link, user?.role);
    if (resolved.path) {
      navigate(resolved.path);
      return;
    }
    if (resolved.reason === "forbidden") {
      toast.info("That page is outside your current workspace.");
      navigate(resolved.fallbackPath);
      return;
    }
    toast.error("This notification link cannot be opened.");
  };

  return (
    <DashboardMotionRoot>
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="Activity feed"
          title={
            <>
              <Bell className="h-6 w-6 text-[#16A085]" aria-hidden="true" />
              Notifications
            </>
          }
          description="Real-time workflow updates across offers, pickup schedules, verification, and payments."
          actions={
            unread > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={markAll}
                disabled={markingAll}
                className="min-h-[40px] rounded-xl border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
              >
                <CheckCheck aria-hidden="true" /> Mark all read ({unread})
              </Button>
            ) : undefined
          }
        />

        <div
          role="tablist"
          aria-label="Notification filter"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { value: "all", label: "All" },
              { value: "unread", label: `Unread${unread > 0 ? ` (${unread})` : ""}` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.value)}
                className={cn(
                  "rounded-xl px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]",
                  active
                    ? "bg-[#0B4035] text-[#F5F0E5] shadow-sm"
                    : "border border-[#0B4035]/15 bg-white text-[#071E1A] hover:bg-[#0B4035]/5",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && <ErrorBanner message={error} onRetry={retry} />}

        {loading && <LoadingSkeleton rows={4} />}

        {!loading && !error && items.length === 0 && (
          <EmptyState
            icon={Bell}
            title={filter === "unread" ? "No unread notifications" : "All caught up"}
            description={
              filter === "unread"
                ? "Every notification has been marked as read."
                : "No notifications yet. Workflow updates (offers, pickups, payments) will appear here."
            }
          />
        )}

        {!loading && items.length > 0 && (
          <Card className="overflow-hidden border-[#0B4035]/12 bg-white shadow-sm">
            <CardContent className="p-0">
              <ul className="divide-y divide-[#0B4035]/10">
                {items.map((notification) => {
                  const relativeTime = formatNotificationRelativeTime(
                    notification.created_at,
                  );
                  const fullTime = formatNotificationFullDateTime(
                    notification.created_at,
                  );
                  const isMarking = markingIds.has(notification.id);
                  const hasLink = Boolean(notification.link && notification.link.trim());

                  return (
                    <li
                      key={notification.id}
                      className={cn(
                        "flex flex-wrap items-start justify-between gap-3 px-4 py-4 transition-colors sm:px-5",
                        notification.read
                          ? ""
                          : "border-l-4 border-l-[#16A085] bg-[#16A085]/[0.06]",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        {hasLink ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenNotification(notification)}
                            className="group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
                          >
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#071E1A] group-hover:text-[#16A085]">
                              <span>{notification.title}</span>
                              <ArrowUpRight
                                className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                                aria-hidden="true"
                              />
                              {!notification.read && (
                                <Badge variant="warning" className="text-[10px]">
                                  new
                                </Badge>
                              )}
                            </div>
                            {notification.body && (
                              <p className="mt-1 text-xs leading-relaxed text-[#0B4035]/80">
                                {notification.body}
                              </p>
                            )}
                          </button>
                        ) : (
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#071E1A]">
                              <span>{notification.title}</span>
                              {!notification.read && (
                                <Badge variant="warning" className="text-[10px]">
                                  new
                                </Badge>
                              )}
                            </div>
                            {notification.body && (
                              <p className="mt-1 text-xs leading-relaxed text-[#0B4035]/80">
                                {notification.body}
                              </p>
                            )}
                          </div>
                        )}
                        <p
                          title={fullTime}
                          className="mt-1 text-[11px] text-[#0B4035]/60"
                        >
                          {relativeTime}
                        </p>
                      </div>
                      {!notification.read && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isMarking}
                          onClick={() => void markOne(notification.id)}
                          className="shrink-0 rounded-xl text-[#0B4035] hover:bg-[#0B4035]/10"
                        >
                          Mark read
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}

        {hasMore && (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
              className="min-h-[42px] rounded-xl border-[#0B4035]/20 bg-white px-6 text-[#071E1A] hover:bg-[#0B4035]/5"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </div>
    </DashboardMotionRoot>
  );
}

function toast_error() {
  toast.error("The notification action failed. Please try again.");
}
