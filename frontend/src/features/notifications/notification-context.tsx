/** Shared in-app notification state across all authenticated workspaces. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";

import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { subscribeMutationRefresh } from "@/lib/notification-events";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/workflow-api";
import type { AppNotification } from "@/types/workflow";

export type NotificationFilter = "all" | "unread";

const DEFAULT_PAGE_SIZE = 10;
const RECENT_PREVIEW_SIZE = 5;
const POLL_INTERVAL_MS = 60_000;
const FOCUS_THROTTLE_MS = 5_000;
const MUTATION_DEBOUNCE_MS = 250;

export interface NotificationContextValue {
  notifications: AppNotification[];
  recentNotifications: AppNotification[];
  unreadCount: number;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  filter: NotificationFilter;
  setFilter: (next: NotificationFilter) => void;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  markingIds: ReadonlySet<string>;
  markingAll: boolean;
  setBellOpen: (open: boolean) => void;
  refreshNotifications: (options?: { silent?: boolean; syncRecent?: boolean }) => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  loadMore: () => Promise<void>;
  markAsRead: (id: string) => Promise<boolean>;
  markAllAsRead: () => Promise<boolean>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
);

function formatNotificationError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503 || err.status === 0) {
      return "Unable to reach notifications right now. The server may be waking up — please retry.";
    }
    if (err.status === 403) {
      return "You do not have permission to view these notifications.";
    }
    if (err.status >= 500) {
      return "Notification service is temporarily unavailable. Please try again.";
    }
    return err.message || "Could not load notifications.";
  }
  return "Could not load notifications. Please check your connection and try again.";
}

function isAuthExpiryError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [recentNotifications, setRecentNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [filter, setFilterState] = useState<NotificationFilter>("all");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [markingIds, setMarkingIds] = useState<Set<string>>(() => new Set());
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [bellOpen, setBellOpen] = useState<boolean>(false);

  const mountedRef = useRef<boolean>(true);
  const sessionEpochRef = useRef<number>(0);
  const listSeqRef = useRef<number>(0);
  const recentSeqRef = useRef<number>(0);
  const unreadSeqRef = useRef<number>(0);
  const userIdRef = useRef<string | null>(null);
  const initializedRouteRef = useRef<string | null>(null);
  const filterRef = useRef<NotificationFilter>("all");
  const notificationsRef = useRef<AppNotification[]>([]);
  const recentNotificationsRef = useRef<AppNotification[]>([]);
  const unreadRef = useRef<number>(0);
  const bellOpenRef = useRef<boolean>(false);
  const lastFocusRefreshRef = useRef<number>(0);
  const inFlightMarkIdsRef = useRef<Set<string>>(new Set());
  const inFlightMarkAllRef = useRef<boolean>(false);
  const mutationTimerRef = useRef<number | null>(null);

  filterRef.current = filter;
  notificationsRef.current = notifications;
  recentNotificationsRef.current = recentNotifications;
  unreadRef.current = unreadCount;
  bellOpenRef.current = bellOpen;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (mutationTimerRef.current !== null) {
        window.clearTimeout(mutationTimerRef.current);
      }
    };
  }, []);

  const canApplyResult = useCallback((epoch: number, expectedUserId: string | null) => {
    return (
      mountedRef.current &&
      sessionEpochRef.current === epoch &&
      userIdRef.current !== null &&
      userIdRef.current === expectedUserId
    );
  }, []);

  const fetchUnreadSafe = useCallback(async (): Promise<number> => {
    if (typeof getUnreadNotificationCount === "function") {
      const res = await getUnreadNotificationCount();
      return typeof res?.unread === "number" ? res.unread : 0;
    }
    const pageData = await listNotifications({ page: 1, page_size: 1 });
    return typeof pageData?.unread === "number" ? pageData.unread : 0;
  }, []);

  const refreshRecentNotifications = useCallback(async () => {
    const activeUserId = userIdRef.current;
    if (!activeUserId) return;

    const epoch = sessionEpochRef.current;
    const recentSeq = ++recentSeqRef.current;
    try {
      const data = await listNotifications({
        page: 1,
        page_size: RECENT_PREVIEW_SIZE,
        unread_only: false,
      });
      if (!canApplyResult(epoch, activeUserId) || recentSeq !== recentSeqRef.current) {
        return;
      }
      const items = Array.isArray(data?.items) ? data.items : [];
      setRecentNotifications(items.slice(0, RECENT_PREVIEW_SIZE));
      if (typeof data?.unread === "number") {
        setUnreadCount(data.unread);
      }
    } catch (err) {
      if (!canApplyResult(epoch, activeUserId) || recentSeq !== recentSeqRef.current) {
        return;
      }
      if (!isAuthExpiryError(err)) {
        setError(formatNotificationError(err));
      }
    }
  }, [canApplyResult]);

  const refreshNotifications = useCallback(
    async (options?: {
      silent?: boolean;
      targetFilter?: NotificationFilter;
      syncRecent?: boolean;
    }) => {
      const activeUserId = userIdRef.current;
      if (!activeUserId) return;

      const epoch = sessionEpochRef.current;
      const activeFilter = options?.targetFilter ?? filterRef.current;
      const listSeq = ++listSeqRef.current;
      const shouldSyncRecent =
        activeFilter === "all" || (options?.syncRecent ?? true);
      const recentSeq =
        activeFilter === "unread" && shouldSyncRecent ? ++recentSeqRef.current : recentSeqRef.current;

      if (!options?.silent) {
        setLoading(true);
      }
      setError(null);

      try {
        if (activeFilter === "all") {
          const allRecentSeq = ++recentSeqRef.current;
          const data = await listNotifications({
            page: 1,
            page_size: DEFAULT_PAGE_SIZE,
            unread_only: false,
          });
          if (!canApplyResult(epoch, activeUserId)) return;

          const items = Array.isArray(data?.items) ? data.items : [];
          if (listSeq === listSeqRef.current) {
            setNotifications(items);
            setTotal(typeof data?.total === "number" ? data.total : items.length);
            setPage(1);
            if (typeof data?.unread === "number") {
              setUnreadCount(data.unread);
            }
          }
          if (allRecentSeq === recentSeqRef.current) {
            setRecentNotifications(items.slice(0, RECENT_PREVIEW_SIZE));
          }
        } else {
          const [filteredData, recentData] = await Promise.all([
            listNotifications({
              page: 1,
              page_size: DEFAULT_PAGE_SIZE,
              unread_only: true,
            }),
            shouldSyncRecent
              ? listNotifications({
                  page: 1,
                  page_size: RECENT_PREVIEW_SIZE,
                  unread_only: false,
                })
              : Promise.resolve(null),
          ]);
          if (!canApplyResult(epoch, activeUserId)) return;

          const filteredItems = Array.isArray(filteredData?.items) ? filteredData.items : [];
          if (listSeq === listSeqRef.current) {
            setNotifications(filteredItems);
            setTotal(
              typeof filteredData?.total === "number"
                ? filteredData.total
                : filteredItems.length,
            );
            setPage(1);
            if (typeof filteredData?.unread === "number") {
              setUnreadCount(filteredData.unread);
            }
          }
          if (recentData && recentSeq === recentSeqRef.current) {
            const recentItems = Array.isArray(recentData.items) ? recentData.items : [];
            setRecentNotifications(recentItems.slice(0, RECENT_PREVIEW_SIZE));
            if (typeof recentData.unread === "number") {
              setUnreadCount(recentData.unread);
            }
          }
        }
      } catch (err) {
        if (!canApplyResult(epoch, activeUserId) || listSeq !== listSeqRef.current) {
          return;
        }
        if (!isAuthExpiryError(err)) {
          setError(formatNotificationError(err));
        }
      } finally {
        if (
          canApplyResult(epoch, activeUserId) &&
          listSeq === listSeqRef.current &&
          !options?.silent
        ) {
          setLoading(false);
        }
      }
    },
    [canApplyResult],
  );

  const refreshUnreadCount = useCallback(async () => {
    const activeUserId = userIdRef.current;
    if (!activeUserId) return;

    const epoch = sessionEpochRef.current;
    const unreadSeq = ++unreadSeqRef.current;
    try {
      const nextUnread = await fetchUnreadSafe();
      if (!canApplyResult(epoch, activeUserId) || unreadSeq !== unreadSeqRef.current) {
        return;
      }

      const previousUnread = unreadRef.current;
      setUnreadCount(nextUnread);

      if (nextUnread !== previousUnread) {
        await refreshNotifications({ silent: true, syncRecent: true });
      } else if (bellOpenRef.current) {
        await refreshRecentNotifications();
      }
    } catch (err) {
      if (!canApplyResult(epoch, activeUserId) || unreadSeq !== unreadSeqRef.current) {
        return;
      }
      if (!isAuthExpiryError(err)) {
        setError(formatNotificationError(err));
      }
    }
  }, [
    canApplyResult,
    fetchUnreadSafe,
    refreshNotifications,
    refreshRecentNotifications,
  ]);

  const setFilter = useCallback(
    (next: NotificationFilter) => {
      if (next === filterRef.current) return;
      filterRef.current = next;
      setFilterState(next);
      void refreshNotifications({
        targetFilter: next,
        syncRecent: recentNotificationsRef.current.length === 0,
      });
    },
    [refreshNotifications],
  );

  const loadMore = useCallback(async () => {
    const activeUserId = userIdRef.current;
    if (!activeUserId || loadingMore) return;

    const epoch = sessionEpochRef.current;
    const startListSeq = listSeqRef.current;
    const nextPage = page + 1;
    const activeFilter = filterRef.current;
    setLoadingMore(true);
    setError(null);

    try {
      const data = await listNotifications({
        page: nextPage,
        page_size: DEFAULT_PAGE_SIZE,
        unread_only: activeFilter === "unread",
      });
      if (!canApplyResult(epoch, activeUserId) || startListSeq !== listSeqRef.current) {
        return;
      }

      const nextItems = Array.isArray(data?.items) ? data.items : [];
      setNotifications((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of nextItems) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setPage(nextPage);
      if (typeof data?.total === "number") {
        setTotal(data.total);
      }
      if (typeof data?.unread === "number") {
        setUnreadCount(data.unread);
      }
    } catch (err) {
      if (!canApplyResult(epoch, activeUserId)) return;
      if (!isAuthExpiryError(err)) {
        setError(formatNotificationError(err));
      }
    } finally {
      if (canApplyResult(epoch, activeUserId)) {
        setLoadingMore(false);
      }
    }
  }, [canApplyResult, loadingMore, page]);

  const markAsRead = useCallback(
    async (id: string): Promise<boolean> => {
      const activeUserId = userIdRef.current;
      if (!activeUserId || inFlightMarkIdsRef.current.has(id)) return false;

      const epoch = sessionEpochRef.current;
      inFlightMarkIdsRef.current.add(id);
      setMarkingIds(new Set(inFlightMarkIdsRef.current));

      try {
        await markNotificationRead(id);
        if (!canApplyResult(epoch, activeUserId)) return false;

        const nowIso = new Date().toISOString();
        const wasUnread =
          notificationsRef.current.some((item) => item.id === id && !item.read) ||
          recentNotificationsRef.current.some((item) => item.id === id && !item.read);

        setRecentNotifications((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, read: true, read_at: item.read_at ?? nowIso }
              : item,
          ),
        );

        setNotifications((prev) => {
          if (filterRef.current === "unread") {
            return prev.filter((item) => item.id !== id);
          }
          return prev.map((item) =>
            item.id === id
              ? { ...item, read: true, read_at: item.read_at ?? nowIso }
              : item,
          );
        });

        if (wasUnread) {
          setUnreadCount((prev) => Math.max(0, prev - 1));
          if (filterRef.current === "unread") {
            setTotal((prev) => Math.max(0, prev - 1));
          }
        }
        return true;
      } catch (err) {
        if (canApplyResult(epoch, activeUserId) && !isAuthExpiryError(err)) {
          setError(formatNotificationError(err));
        }
        return false;
      } finally {
        inFlightMarkIdsRef.current.delete(id);
        if (mountedRef.current) {
          setMarkingIds(new Set(inFlightMarkIdsRef.current));
        }
      }
    },
    [canApplyResult],
  );

  const markAllAsRead = useCallback(async (): Promise<boolean> => {
    const activeUserId = userIdRef.current;
    if (!activeUserId || inFlightMarkAllRef.current) return false;

    const epoch = sessionEpochRef.current;
    inFlightMarkAllRef.current = true;
    setMarkingAll(true);

    try {
      await markAllNotificationsRead();
      if (!canApplyResult(epoch, activeUserId)) return false;

      const nowIso = new Date().toISOString();
      setUnreadCount(0);
      setRecentNotifications((prev) =>
        prev.map((item) => ({ ...item, read: true, read_at: item.read_at ?? nowIso })),
      );
      if (filterRef.current === "unread") {
        setNotifications([]);
        setTotal(0);
        setPage(1);
      } else {
        setNotifications((prev) =>
          prev.map((item) => ({ ...item, read: true, read_at: item.read_at ?? nowIso })),
        );
      }
      return true;
    } catch (err) {
      if (canApplyResult(epoch, activeUserId) && !isAuthExpiryError(err)) {
        setError(formatNotificationError(err));
      }
      return false;
    } finally {
      inFlightMarkAllRef.current = false;
      if (mountedRef.current) {
        setMarkingAll(false);
      }
    }
  }, [canApplyResult]);

  // Reset state immediately on logout or user switch, and initialize for the new user.
  useEffect(() => {
    sessionEpochRef.current += 1;
    listSeqRef.current += 1;
    recentSeqRef.current += 1;
    unreadSeqRef.current += 1;
    userIdRef.current = user?.id ?? null;

    if (mutationTimerRef.current !== null) {
      window.clearTimeout(mutationTimerRef.current);
      mutationTimerRef.current = null;
    }
    inFlightMarkIdsRef.current.clear();
    inFlightMarkAllRef.current = false;

    setNotifications([]);
    setRecentNotifications([]);
    setUnreadCount(0);
    setTotal(0);
    setPage(1);
    filterRef.current = "all";
    setFilterState("all");
    setLoading(false);
    setLoadingMore(false);
    setError(null);
    setMarkingIds(new Set());
    setMarkingAll(false);
    setBellOpen(false);

    if (!user) {
      initializedRouteRef.current = null;
      return;
    }

    initializedRouteRef.current = `${user.id}:${location.pathname}`;
    void refreshUnreadCount();
    void refreshNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, refreshNotifications, refreshUnreadCount]);

  // Lightweight unread refresh after subsequent route navigation (skips initial login route already fetched above).
  useEffect(() => {
    if (!user) return;
    const routeKey = `${user.id}:${location.pathname}`;
    if (initializedRouteRef.current === routeKey) return;
    initializedRouteRef.current = routeKey;

    void refreshUnreadCount();
    // Refresh notifications list cleanly when landing on the notification centre.
    if (location.pathname === "/notifications") {
      void refreshNotifications({ silent: notifications.length > 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, user?.id]);

  // Periodic polling (paused when hidden) + visibility/focus refresh.
  useEffect(() => {
    if (!user) return;

    const intervalId = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void refreshUnreadCount();
    }, POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_THROTTLE_MS) {
        return;
      }
      lastFocusRefreshRef.current = now;
      void refreshUnreadCount();
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [user?.id, refreshUnreadCount]);

  // Debounced refresh after workflow mutations.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeMutationRefresh(() => {
      if (mutationTimerRef.current !== null) {
        window.clearTimeout(mutationTimerRef.current);
      }
      mutationTimerRef.current = window.setTimeout(() => {
        mutationTimerRef.current = null;
        void refreshNotifications({ silent: true, syncRecent: true });
      }, MUTATION_DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();
      if (mutationTimerRef.current !== null) {
        window.clearTimeout(mutationTimerRef.current);
        mutationTimerRef.current = null;
      }
    };
  }, [user?.id, refreshNotifications]);

  // Refresh recent list (always All filter) when bell dropdown opens.
  useEffect(() => {
    if (!user || !bellOpen) return;
    if (filterRef.current === "all") {
      void refreshNotifications({ silent: recentNotificationsRef.current.length > 0 });
    } else {
      void refreshRecentNotifications();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bellOpen]);

  const hasMore = notifications.length < total;

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      recentNotifications,
      unreadCount,
      total,
      page,
      pageSize: DEFAULT_PAGE_SIZE,
      hasMore,
      filter,
      setFilter,
      loading,
      loadingMore,
      error,
      markingIds,
      markingAll,
      setBellOpen,
      refreshNotifications,
      refreshUnreadCount,
      loadMore,
      markAsRead,
      markAllAsRead,
    }),
    [
      notifications,
      recentNotifications,
      unreadCount,
      total,
      page,
      hasMore,
      filter,
      setFilter,
      loading,
      loadingMore,
      error,
      markingIds,
      markingAll,
      refreshNotifications,
      refreshUnreadCount,
      loadMore,
      markAsRead,
      markAllAsRead,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return context;
}

export function useOptionalNotifications(): NotificationContextValue | null {
  return useContext(NotificationContext) ?? null;
}
