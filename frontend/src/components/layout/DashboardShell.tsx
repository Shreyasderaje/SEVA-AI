import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  CreditCard,
  HandHeart,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  PlusSquare,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";
import { div, span } from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import {
  DASHBOARD_EASE,
  DashboardMotionRoot,
} from "@/components/dashboard/DashboardPrimitives";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { listNotifications } from "@/lib/workflow-api";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/auth";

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
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Poll unread notifications count while signed in (relocated cleanly from AppShell).
  useEffect(() => {
    if (!user) {
      setUnread(null);
      return;
    }
    let cancelled = false;
    const refresh = () =>
      Promise.resolve(listNotifications())
        .then((data) => {
          if (!cancelled && data && typeof data.unread === "number") {
            setUnread(data.unread);
          }
        })
        .catch(() => undefined);
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, location.pathname]);

  // Close mobile drawer on route change.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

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
            {item.showUnreadBadge && unread !== null && unread > 0 && (
              <span className="rounded-full bg-[#F1B84B] px-2 py-0.5 text-[11px] font-bold text-[#071E1A]">
                {unread}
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
                <Button
                  asChild
                  variant="ghost"
                  aria-label={`Notifications (${unread ?? 0} unread)`}
                  className="relative h-11 w-11 rounded-xl p-0 hover:bg-[#0B4035]/10"
                >
                  <Link to="/notifications">
                    <Bell className="h-4 w-4 text-[#071E1A]" aria-hidden="true" />
                    {unread !== null && unread > 0 && (
                      <span className="absolute right-1.5 top-1.5 rounded-full bg-[#F1B84B] px-1.5 text-[10px] font-bold leading-4 text-[#071E1A]">
                        {unread}
                      </span>
                    )}
                  </Link>
                </Button>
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
