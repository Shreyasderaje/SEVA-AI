/** Notification center (M4) — list, unread count, mark read. */

import { Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/workflow-api";
import type { NotificationsPageData } from "@/types/workflow";

export function NotificationsPage() {
  const [data, setData] = useState<NotificationsPageData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listNotifications()
      .then(setData)
      .catch(() => setError("Could not load notifications."));
  }, []);

  useEffect(load, [load]);

  const markOne = async (id: string) => {
    try {
      await markNotificationRead(id);
      setData((current) =>
        current
          ? {
              ...current,
              unread: Math.max(0, current.unread - 1),
              items: current.items.map((n) =>
                n.id === id ? { ...n, read: true } : n,
              ),
            }
          : current,
      );
    } catch {
      toast_error();
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      setData((current) =>
        current
          ? {
              ...current,
              unread: 0,
              items: current.items.map((n) => ({ ...n, read: true })),
            }
          : current,
      );
    } catch {
      toast_error();
    }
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
            data && data.unread > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={markAll}
                className="min-h-[40px] rounded-xl border-[#0B4035]/20 bg-white text-[#071E1A] hover:bg-[#0B4035]/5"
              >
                <CheckCheck aria-hidden="true" /> Mark all read ({data.unread})
              </Button>
            ) : undefined
          }
        />

        {error && <ErrorBanner message={error} onRetry={load} />}

        {!data && !error && <LoadingSkeleton rows={4} />}

        {data && data.items.length === 0 && (
          <EmptyState
            icon={Bell}
            title="All caught up"
            description="No notifications yet. Workflow updates (offers, pickups, payments) will appear here."
          />
        )}

        {data && data.items.length > 0 && (
          <Card className="overflow-hidden border-[#0B4035]/12 bg-white shadow-sm">
            <CardContent className="p-0">
              <ul className="divide-y divide-[#0B4035]/10">
                {data.items.map((notification) => (
                  <li
                    key={notification.id}
                    className={`flex flex-wrap items-start justify-between gap-3 px-4 py-4 transition-colors sm:px-5 ${
                      notification.read
                        ? ""
                        : "border-l-4 border-l-[#16A085] bg-[#16A085]/[0.06]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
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
                      <p className="mt-1 text-[11px] text-[#0B4035]/60">
                        {new Date(notification.created_at).toLocaleString()}
                      </p>
                    </div>
                    {!notification.read && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => markOne(notification.id)}
                        className="shrink-0 rounded-xl text-[#0B4035] hover:bg-[#0B4035]/10"
                      >
                        Mark read
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardMotionRoot>
  );
}

function toast_error() {
  toast.error("The notification action failed. Please try again.");
}
