/** Compact, shared-state notification preview card for Donor, Organization, and Admin dashboards. */

import { ArrowUpRight, Bell, RefreshCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useOptionalAuth } from "@/features/auth/auth-context";
import { useOptionalNotifications } from "@/features/notifications/notification-context";
import {
  formatNotificationFullDateTime,
  formatNotificationRelativeTime,
  resolveSafeNotificationLink,
} from "@/lib/notification-utils";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types/workflow";

interface RecentNotificationsCardProps {
  title?: string;
  description?: string;
  emptyMessage?: string;
  limit?: number;
  className?: string;
  /** Optional standalone fallback items when rendered outside NotificationProvider. */
  fallbackItems?: AppNotification[] | null;
  fallbackUnread?: number;
  fallbackError?: string | null;
  onRetryFallback?: () => void;
  /** If true, omit the card when rendered without NotificationProvider (keeps legacy standalone unit tests isolated). */
  requireProvider?: boolean;
}

export function RecentNotificationsCard({
  title = "Recent notifications",
  description = "Latest workflow updates",
  emptyMessage = "No recent workflow notifications yet.",
  limit = 3,
  className,
  fallbackItems,
  fallbackUnread = 0,
  fallbackError = null,
  onRetryFallback,
  requireProvider = false,
}: RecentNotificationsCardProps) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const navigate = useNavigate();
  const shared = useOptionalNotifications();

  if (requireProvider && !shared) {
    return null;
  }

  const items = (shared ? shared.recentNotifications : (fallbackItems ?? [])).slice(
    0,
    limit,
  );
  const unread = shared ? shared.unreadCount : fallbackUnread;
  const loading = shared ? shared.loading && items.length === 0 : false;
  const error = shared ? shared.error : fallbackError;

  const handleOpen = async (item: AppNotification) => {
    if (shared && !item.read) {
      await shared.markAsRead(item.id);
    }
    if (!item.link) return;

    const resolved = resolveSafeNotificationLink(item.link, user?.role);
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
    <Card
      className={cn(
        "min-w-0 overflow-hidden border-[#0B4035]/12 bg-white shadow-sm",
        className,
      )}
    >
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-[#0B4035]/10 pb-4">
        <div className="min-w-0 flex-1">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#071E1A]">
            <Bell className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
            <span>{title}</span>
            {unread > 0 && (
              <Badge variant="warning" className="text-[10px]">
                {unread > 99 ? "99+" : unread} unread
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            {unread > 0 ? `${unread} unread updates` : description}
          </CardDescription>
        </div>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="text-[#0B4035] hover:bg-[#0B4035]/8"
        >
          <Link to="/notifications">Open notification centre</Link>
        </Button>
      </CardHeader>

      <CardContent className="pt-4">
        {error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-[#071E1A]">
            <p className="font-medium text-destructive">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                shared ? void shared.refreshNotifications() : onRetryFallback?.()
              }
              className="mt-2 h-8 rounded-lg border-[#0B4035]/20 text-xs"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : loading ? (
          <div className="space-y-2 py-2 text-xs text-[#0B4035]/70">
            <p>Loading recent notifications…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#0B4035]/15 bg-[#F5F0E5]/45 p-5 text-center text-xs leading-relaxed text-[#0B4035]/75">
            {emptyMessage}
          </div>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {items.map((item) => {
              const relative = formatNotificationRelativeTime(item.created_at);
              const fullDate = formatNotificationFullDateTime(item.created_at);
              const hasLink = Boolean(item.link && item.link.trim());
              return (
                <li
                  key={item.id}
                  className={cn(
                    "rounded-xl border p-3 text-xs transition-colors",
                    item.read
                      ? "border-[#0B4035]/10 bg-[#F5F0E5]/30"
                      : "border-[#16A085]/35 bg-[#16A085]/8",
                  )}
                >
                  {hasLink ? (
                    <button
                      type="button"
                      onClick={() => void handleOpen(item)}
                      className="group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#071E1A] group-hover:text-[#16A085]">
                          {!item.read && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-[#16A085]"
                              aria-label="Unread"
                            />
                          )}
                          <span className="truncate">{item.title}</span>
                        </span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0 text-[#0B4035]/60 group-hover:text-[#16A085]"
                          aria-hidden="true"
                        />
                      </div>
                      {item.body && (
                        <p className="mt-0.5 line-clamp-2 text-[#0B4035]/75">
                          {item.body}
                        </p>
                      )}
                      <p
                        title={fullDate}
                        className="mt-1 text-[10px] text-[#0B4035]/60"
                      >
                        {relative}
                      </p>
                    </button>
                  ) : (
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-[#071E1A]">
                        {!item.read && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-[#16A085]"
                            aria-label="Unread"
                          />
                        )}
                        <span>{item.title}</span>
                      </div>
                      {item.body && (
                        <p className="mt-0.5 line-clamp-2 text-[#0B4035]/75">
                          {item.body}
                        </p>
                      )}
                      <p
                        title={fullDate}
                        className="mt-1 text-[10px] text-[#0B4035]/60"
                      >
                        {relative}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
