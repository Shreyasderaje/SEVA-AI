import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Building2,
  Check,
  CheckCheck,
  ClipboardList,
  CreditCard,
  HandHeart,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  PlusSquare,
  RefreshCw,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";
import { div, span } from "motion/react-m";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
} from "@/components/dashboard/DashboardPrimitives";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { useOptionalNotifications } from "@/features/notifications/notification-context";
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
import type { UserRole } from "@/types/auth";
import type { AppNotification } from "@/types/workflow";

const m = { div, span };

export interface DashboardNavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  matchPrefix?: string;
  showUnreadBadge?: boolean;
}

export const ROLE_NAV_ITEMS: Record<UserRole, DashboardNavItem[]> = {
  donor: [
    { label: "Overview", to: "/dashboard", icon: LayoutDashboard, end: true },
    {
      label: "My Donations",
      to: "/donations",
      icon: ClipboardList,
      end: true,
      matchPrefix: "/donations/",
      // Exclude /donations/new from highlighting My Donations
    },
    { label: "Create Donation", to: "/donations/new", icon: PackagePlus, end: true },
    {
      label: "Notifications",
      to: "/notifications",
      icon: Bell,
      showUnreadBadge: true,
    },
    { label: "Account", to: "/account", icon: UserCircle },
  ],
  organization: [
    { label: "Overview", to: "/organization", icon: Building2, end: true },
    { label: "Incoming Offers", to: "/organization/offers", icon: Inbox },
    {
      label: "Manage Needs",
      to: "/organization/needs/new",
      icon: PlusSquare,
      matchPrefix: "/organization/needs",
    },
    { label: "Payment Setup", to: "/organization/payments", icon: CreditCard },
    {
      label: "Notifications",
      to: "/notifications",
      icon: Bell,
      showUnreadBadge: true,
    },
    { label: "Account", to: "/account", icon: UserCircle },
  ],
  admin: [
    { label: "Analytics Overview", to: "/admin", icon: BarChart3, end: true },
    {
      label: "Organization Verification",
      to: "/admin/organizations",
      icon: ShieldCheck,
      matchPrefix: "/admin/organizations",
    },
    { label: "Payment Verification", to: "/admin/payments", icon: CreditCard },
    {
      label: "Notifications",
      to: "/notifications",
      icon: Bell,
      showUnreadBadge: true,
    },
    { label: "Account", to: "/account", icon: UserCircle },
  ],
};

const ROLE_WORKSPACE_LABELS: Record<UserRole, string> = {
  donor: "Donor Workspace",
  organization: "Organization Workspace",
  admin: "Admin Workspace",
};

function isNavItemActive(item: DashboardNavItem, pathname: string): boolean {
  if (item.to === "/donations") {
    return (
      pathname === "/donations" ||
      (pathname.startsWith("/donations/") && pathname !== "/donations/new")
    );
  }
  if (item.to === "/organization") {
    return pathname === "/organization" || pathname === "/organization/apply";
  }
  if (item.end) {
    return pathname === item.to;
  }
  if (item.matchPrefix) {
    return pathname === item.to || pathname.startsWith(item.matchPrefix);
  }
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export function DashboardShell() {
  const { user, logout } = useAuth();
  const sharedNotifications = useOptionalNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [fallbackUnread, setFallbackUnread] = useState<number>(0);
  const [fallbackRecent, setFallbackRecent] = useState<AppNotification[]>([]);
  const [fallbackLoading, setFallbackLoading] = useState<boolean>(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const [bellOpen, setBellOpenState] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const bellContainerRef = useRef<HTMLDivElement>(null);

  const sharedSetBellOpen = sharedNotifications?.setBellOpen;
  const setBellOpen = useCallback(
    (open: boolean) => {
      setBellOpenState(open);
      sharedSetBellOpen?.(open);
    },
    [sharedSetBellOpen],
  );

  // Fallback unread fetch ONLY when rendered standalone without NotificationProvider (e.g. unit tests).
  const refreshFallback = useCallback(async () => {
    if (!user || sharedNotifications) return;
    setFallbackLoading(true);
    setFallbackError(null);
    try {
      const data = await listNotifications(1);
      if (data) {
        if (typeof data.unread === "number") setFallbackUnread(data.unread);
        if (Array.isArray(data.items)) setFallbackRecent(data.items.slice(0, 5));
      }
    } catch {
      setFallbackError("Could not load notifications.");
    } finally {
      setFallbackLoading(false);
    }
  }, [sharedNotifications, user]);

  useEffect(() => {
    if (sharedNotifications) return;
    if (!user) {
      setFallbackUnread(0);
      setFallbackRecent([]);
      setFallbackError(null);
      return;
    }
    void refreshFallback();
  }, [sharedNotifications, user, location.pathname, refreshFallback]);

  const unread = sharedNotifications ? sharedNotifications.unreadCount : fallbackUnread;
  const recentNotifications = sharedNotifications
    ? sharedNotifications.recentNotifications
    : fallbackRecent;
  const bellLoading = sharedNotifications ? sharedNotifications.loading : fallbackLoading;
  const bellError = sharedNotifications ? sharedNotifications.error : fallbackError;
  const formattedBadge = unread > 99 ? "99+" : String(unread);

  // Close mobile drawer and bell dropdown only on actual route navigation.
  useEffect(() => {
    setDrawerOpen(false);
    setBellOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Close bell dropdown on Escape or outside click.
  useEffect(() => {
    if (!bellOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBellOpen(false);
        bellButtonRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        bellContainerRef.current &&
        !bellContainerRef.current.contains(event.target as Node)
      ) {
        setBellOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [bellOpen, setBellOpen]);

  // Accessible Escape key + focus move when drawer opens/closes.
  useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const handleMarkOne = async (id: string) => {
    if (sharedNotifications) {
      await sharedNotifications.markAsRead(id);
      return;
    }
    try {
      if (typeof markNotificationRead === "function") {
        await markNotificationRead(id);
      }
      setFallbackRecent((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item)),
      );
      setFallbackUnread((prev) => Math.max(0, prev - 1));
    } catch {
      toast.error("Could not mark notification as read.");
    }
  };

  const handleMarkAll = async () => {
    if (sharedNotifications) {
      await sharedNotifications.markAllAsRead();
      return;
    }
    try {
      if (typeof markAllNotificationsRead === "function") {
        await markAllNotificationsRead();
      }
      setFallbackRecent((prev) => prev.map((item) => ({ ...item, read: true })));
      setFallbackUnread(0);
    } catch {
      toast.error("Could not mark notifications as read.");
    }
  };

  const handleNotificationOpen = async (notification: AppNotification) => {
    if (!notification.read) {
      await handleMarkOne(notification.id);
    }
    if (!notification.link) return;

    const resolved = resolveSafeNotificationLink(notification.link, user?.role);
    if (resolved.path) {
      setBellOpen(false);
      navigate(resolved.path);
      return;
    }
    if (resolved.reason === "forbidden") {
      setBellOpen(false);
      toast.info("That page is outside your current workspace.");
      navigate(resolved.fallbackPath);
      return;
    }
    toast.error("This notification link cannot be opened.");
  };

  const role: UserRole = user?.role ?? "donor";
  const navItems = ROLE_NAV_ITEMS[role];
  const activeItem =
    navItems.find((item) => isNavItemActive(item, location.pathname)) ??
    navItems[0];

  const handleLogout = () => {
    logout();
    navigate("/", { replace: true });
  };

  const renderNavLinks = () => (
    <nav aria-label="Dashboard navigation" className="flex flex-col gap-1.5">
      {navItems.map((item) => {
        const active = isNavItemActive(item, location.pathname);
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={cn(
              "group relative flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B]",
              active
                ? "bg-[#0B4035] text-[#F5F0E5] shadow-sm"
                : "text-[#D2D8D2] hover:bg-[#102D27] hover:text-[#F5F0E5]",
            )}
          >
            {active && (
              <m.span
                aria-hidden="true"
                initial={{ scaleY: 0.35, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={{ duration: 0.22, ease: DASHBOARD_EASE }}
                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F1B84B]"
              />
            )}
            <span className="flex items-center gap-3">
              <item.icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  active
                    ? "text-[#F1B84B]"
                    : "text-[#B9E4D5]/75 group-hover:text-[#16A085]",
                )}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </span>
            {item.showUnreadBadge && unread > 0 && (
              <span className="rounded-full bg-[#F1B84B] px-2 py-0.5 text-[11px] font-bold text-[#071E1A]">
                {formattedBadge}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <DashboardMotionRoot>
      <div className="flex min-h-screen overflow-x-clip bg-[#F5F0E5] text-[#071E1A]">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-[#B9E4D5]/10 bg-[#071E1A] p-4 text-[#F5F0E5] lg:flex">
          <div className="flex flex-col gap-6">
            <Link
              to="/"
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-lg font-bold tracking-tight text-[#F5F0E5] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B4035] text-[#F1B84B] ring-1 ring-[#16A085]/35">
                <HandHeart className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="flex flex-col">
                <span className="leading-none">SEVA-AI</span>
                <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-[#B9E4D5]/75">
                  {ROLE_WORKSPACE_LABELS[role]}
                </span>
              </span>
            </Link>

            {renderNavLinks()}
          </div>

          <div className="border-t border-[#B9E4D5]/15 pt-4">
            {user && (
              <div className="mb-3 rounded-xl bg-[#102D27]/80 px-3 py-2.5">
                <p className="truncate text-sm font-semibold text-[#F5F0E5]">
                  {user.full_name}
                </p>
                <p className="truncate text-xs text-[#B9E4D5]/75">
                  {user.email}
                </p>
              </div>
            )}
            <Button
              variant="outline"
              onClick={handleLogout}
              className="min-h-[44px] w-full justify-start border-[#B9E4D5]/25 bg-[#102D27]/70 text-[#F5F0E5] hover:border-[#B9E4D5]/50 hover:bg-[#0B4035] hover:text-[#F5F0E5]"
            >
              <LogOut className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
              Log out
            </Button>
          </div>
        </aside>

        {/* Mobile / Tablet Accessible Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard navigation menu"
          >
            <div
              className="fixed inset-0 bg-[#071E1A]/65 backdrop-blur-xs"
              onClick={() => {
                setDrawerOpen(false);
                menuButtonRef.current?.focus();
              }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between bg-[#071E1A] p-4 text-[#F5F0E5] shadow-2xl">
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to="/"
                    className="flex items-center gap-2.5 text-base font-bold text-[#F5F0E5]"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B4035] text-[#F1B84B]">
                      <HandHeart className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>SEVA-AI</span>
                  </Link>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => {
                      setDrawerOpen(false);
                      menuButtonRef.current?.focus();
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-[#D2D8D2] hover:bg-[#102D27] hover:text-[#F5F0E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1B84B]"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {renderNavLinks()}
              </div>

              <div className="border-t border-[#B9E4D5]/15 pt-4">
                {user && (
                  <div className="mb-3 rounded-xl bg-[#102D27]/80 px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-[#F5F0E5]">
                      {user.full_name}
                    </p>
                    <p className="truncate text-xs text-[#B9E4D5]/75">
                      {user.email}
                    </p>
                  </div>
                )}
                <Button
                  variant="outline"
                  onClick={handleLogout}
                  className="min-h-[44px] w-full justify-start border-[#B9E4D5]/25 bg-[#102D27]/70 text-[#F5F0E5] hover:bg-[#0B4035] hover:text-[#F5F0E5]"
                >
                  <LogOut className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                  Log out
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Main Warm Ivory Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-[#0B4035]/12 bg-[#F5F0E5]/95 backdrop-blur">
            <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  ref={menuButtonRef}
                  type="button"
                  aria-label="Open navigation menu"
                  aria-expanded={drawerOpen}
                  onClick={() => setDrawerOpen(true)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#0B4035]/15 bg-white text-[#071E1A] transition-colors hover:bg-[#0B4035]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085] lg:hidden"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <p className="hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-[#16A085] sm:block">
                    {ROLE_WORKSPACE_LABELS[role]}
                  </p>
                  <p className="truncate text-sm font-semibold text-[#071E1A] sm:text-base">
                    {activeItem?.label ?? "Workspace"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {user && (
                  <span className="hidden text-xs font-medium text-[#0B4035]/75 md:inline">
                    {user.full_name}
                  </span>
                )}
                <div ref={bellContainerRef} className="relative">
                  <Button
                    ref={bellButtonRef}
                    type="button"
                    variant="ghost"
                    aria-label={`Notifications (${unread} unread)`}
                    aria-expanded={bellOpen}
                    aria-haspopup="dialog"
                    onClick={() => setBellOpen(!bellOpen)}
                    className="relative h-11 w-11 rounded-xl p-0 hover:bg-[#0B4035]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
                  >
                    <Bell className="h-4 w-4 text-[#071E1A]" aria-hidden="true" />
                    {unread > 0 && (
                      <span
                        data-testid="bell-unread-badge"
                        className="absolute -right-0.5 top-1 rounded-full bg-[#F1B84B] px-1.5 text-[10px] font-bold leading-4 text-[#071E1A]"
                      >
                        {formattedBadge}
                      </span>
                    )}
                  </Button>

                  {bellOpen && (
                    <div
                      role="dialog"
                      aria-label="Recent notifications"
                      className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#0B4035]/15 bg-white text-[#071E1A] shadow-xl sm:w-96"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#0B4035]/10 bg-[#071E1A] px-4 py-3 text-[#F5F0E5]">
                        <div className="flex items-center gap-2">
                          <Bell className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                          <span className="text-sm font-semibold">Notifications</span>
                          {unread > 0 && (
                            <span className="rounded-full bg-[#F1B84B] px-2 py-0.5 text-[10px] font-bold text-[#071E1A]">
                              {formattedBadge}
                            </span>
                          )}
                        </div>
                        {unread > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleMarkAll()}
                            disabled={sharedNotifications?.markingAll}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#B9E4D5] transition-colors hover:bg-[#102D27] hover:text-[#F5F0E5] disabled:opacity-50"
                          >
                            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Mark all as read
                          </button>
                        )}
                      </div>

                      <div className="max-h-80 overflow-y-auto">
                        {bellError ? (
                          <div className="p-4 text-xs text-[#071E1A]">
                            <p className="text-destructive">{bellError}</p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                sharedNotifications
                                  ? void sharedNotifications.refreshNotifications()
                                  : void refreshFallback()
                              }
                              className="mt-2 h-8 rounded-lg border-[#0B4035]/20 text-xs"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              Retry
                            </Button>
                          </div>
                        ) : bellLoading && recentNotifications.length === 0 ? (
                          <div className="space-y-2 p-4 text-xs text-[#0B4035]/70">
                            <p>Loading recent notifications…</p>
                          </div>
                        ) : recentNotifications.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#0B4035]/70">
                            All caught up. Recent updates will appear here.
                          </div>
                        ) : (
                          <ul className="divide-y divide-[#0B4035]/10">
                            {recentNotifications.slice(0, 5).map((item) => {
                              const relative = formatNotificationRelativeTime(item.created_at);
                              const fullDate = formatNotificationFullDateTime(item.created_at);
                              const isMarking =
                                sharedNotifications?.markingIds.has(item.id) ?? false;
                              return (
                                <li
                                  key={item.id}
                                  className={cn(
                                    "flex items-start justify-between gap-2 px-4 py-3 transition-colors",
                                    item.read
                                      ? "bg-white hover:bg-[#F5F0E5]/45"
                                      : "border-l-4 border-l-[#16A085] bg-[#16A085]/[0.07] hover:bg-[#16A085]/[0.12]",
                                  )}
                                >
                                  <button
                                    type="button"
                                    onClick={() => void handleNotificationOpen(item)}
                                    className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      {!item.read && (
                                        <span
                                          className="h-2 w-2 shrink-0 rounded-full bg-[#16A085]"
                                          aria-label="Unread"
                                        />
                                      )}
                                      <p className="truncate text-xs font-semibold text-[#071E1A]">
                                        {item.title}
                                      </p>
                                    </div>
                                    {item.body && (
                                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#0B4035]/80">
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
                                  {!item.read && (
                                    <button
                                      type="button"
                                      onClick={() => void handleMarkOne(item.id)}
                                      disabled={isMarking}
                                      aria-label={`Mark ${item.title} as read`}
                                      title="Mark as read"
                                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#0B4035] hover:bg-[#0B4035]/10 disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>

                      <div className="border-t border-[#0B4035]/10 bg-[#F5F0E5]/55 px-4 py-2.5 text-center">
                        <Link
                          to="/notifications"
                          onClick={() => setBellOpen(false)}
                          className="text-xs font-semibold text-[#0B4035] hover:text-[#16A085] hover:underline"
                        >
                          View all notifications
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
                {role === "donor" && (
                  <Button
                    asChild
                    size="sm"
                    className="hidden h-9 rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27] sm:inline-flex"
                  >
                    <Link to="/donations/new">
                      <PackagePlus className="h-3.5 w-3.5 text-[#F1B84B]" aria-hidden="true" />
                      Create donation
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
            <m.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: DASHBOARD_EASE }}
            >
              <Outlet />
            </m.div>
          </main>

          <footer className="border-t border-[#0B4035]/10 bg-[#F5F0E5]">
            <div className="mx-auto w-full max-w-6xl px-4 py-4 text-xs text-[#0B4035]/70 sm:px-6">
              SEVA-AI — AI-Powered Smart Donation and Charity Resource Management
              System. Payments happen in your own UPI app — this site does not
              process payments.
            </div>
          </footer>
        </div>
      </div>
    </DashboardMotionRoot>
  );
}
