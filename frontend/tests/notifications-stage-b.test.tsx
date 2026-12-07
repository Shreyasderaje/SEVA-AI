/** Comprehensive Stage B frontend notification tests. */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  donationSummary: vi.fn(),
  listMyDonations: vi.fn(),
  getMyOrganization: vi.fn(),
  listMyNeeds: vi.fn(),
  listMyOffers: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  TOKEN_STORAGE_KEY: "seva_token",
  getStoredToken: () => localStorage.getItem("seva_token"),
  setStoredToken: (token: string | null) => {
    if (token) localStorage.setItem("seva_token", token);
    else localStorage.removeItem("seva_token");
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: (...args: unknown[]) => apiMocks.apiFetch(...args),
}));

vi.mock("@/lib/workflow-api", () => ({
  getUnreadNotificationCount: (...args: unknown[]) =>
    apiMocks.getUnreadNotificationCount(...args),
  listNotifications: (...args: unknown[]) => apiMocks.listNotifications(...args),
  markNotificationRead: (...args: unknown[]) => apiMocks.markNotificationRead(...args),
  markAllNotificationsRead: (...args: unknown[]) =>
    apiMocks.markAllNotificationsRead(...args),
  listMyOffers: (...args: unknown[]) => apiMocks.listMyOffers(...args),
  initiateOffer: vi.fn(),
  listDonationOffers: vi.fn(),
  acceptOffer: vi.fn(),
  declineOffer: vi.fn(),
  schedulePickup: vi.fn(),
  markPickedUp: vi.fn(),
  completeOffer: vi.fn(),
  submitUpiSetup: vi.fn(),
  getUpiSetup: vi.fn(),
  getDonationPaymentInfo: vi.fn(),
  submitPayment: vi.fn(),
  listMyPayments: vi.fn(),
  adminListPayments: vi.fn(),
  adminVerifyPayment: vi.fn(),
  adminRejectPayment: vi.fn(),
}));

vi.mock("@/lib/donation-api", () => ({
  donationSummary: (...args: unknown[]) => apiMocks.donationSummary(...args),
  listMyDonations: (...args: unknown[]) => apiMocks.listMyDonations(...args),
  listCategories: vi.fn().mockResolvedValue([]),
  createDonation: vi.fn(),
  cancelDonation: vi.fn(),
  getDonation: vi.fn(),
  classifyImage: vi.fn(),
}));

vi.mock("@/lib/organization-api", () => ({
  getMyOrganization: (...args: unknown[]) => apiMocks.getMyOrganization(...args),
  listMyNeeds: (...args: unknown[]) => apiMocks.listMyNeeds(...args),
  changeNeedStatus: vi.fn(),
  recordFulfilment: vi.fn(),
  applyOrganization: vi.fn(),
  createNeed: vi.fn(),
  updateNeed: vi.fn(),
  getNeed: vi.fn(),
  adminListOrganizations: vi.fn(),
  adminGetOrganization: vi.fn(),
  adminVerifyOrganization: vi.fn(),
  adminRejectOrganization: vi.fn(),
  adminSuspendOrganization: vi.fn(),
  listPublicOrganizations: vi.fn().mockResolvedValue([]),
  listPublicOrgNeeds: vi.fn().mockResolvedValue([]),
}));

import { DashboardShell } from "@/components/layout/DashboardShell";
import { AdminAnalyticsPage } from "@/features/admin/AdminAnalyticsPage";
import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { DonorDashboardPage } from "@/features/donor/DonorDashboardPage";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
import {
  NotificationProvider,
  useNotifications,
} from "@/features/notifications/notification-context";
import { OrgDashboardPage } from "@/features/organizations/OrgDashboardPage";
import { ApiError } from "@/lib/api";
import { emitMutationRefresh } from "@/lib/notification-events";
import {
  formatNotificationFullDateTime,
  formatNotificationRelativeTime,
  parseUtcTimestamp,
  resolveSafeNotificationLink,
} from "@/lib/notification-utils";
import type { User } from "@/types/auth";
import type { AppNotification } from "@/types/workflow";

const DONOR_USER: User = {
  id: "donor-1",
  email: "donor1@seva.example",
  full_name: "Asha Donor",
  role: "donor",
  status: "active",
  created_at: "2026-11-01T00:00:00Z",
};

const ORG_USER: User = {
  id: "org-user-1",
  email: "org1@seva.example",
  full_name: "Hope Trust Owner",
  role: "organization",
  status: "active",
  created_at: "2026-11-01T00:00:00Z",
};

const ADMIN_USER: User = {
  id: "admin-1",
  email: "admin@seva.example",
  full_name: "Seva Admin",
  role: "admin",
  status: "active",
  created_at: "2026-11-01T00:00:00Z",
};

function makeNotification(
  id: string,
  overrides: Partial<AppNotification> = {},
): AppNotification {
  return {
    id,
    type: "offer_sent",
    title: `Notification ${id}`,
    body: `Details for ${id}`,
    link: `/donations/${id}`,
    read: false,
    read_at: null,
    created_at: new Date(Date.now() - 120_000).toISOString(),
    ...overrides,
  };
}

function renderWithProviders(
  user: User,
  initialEntries: string[] = ["/dashboard"],
) {
  localStorage.setItem("seva_token", "jwt-token");
  apiMocks.apiFetch.mockImplementation(async (path: string) => {
    if (path === "/api/auth/me") return user;
    if (path.startsWith("/api/admin/analytics")) {
      return {
        range_days: 30,
        generated_at: "2026-12-07T10:00:00Z",
        cards: {
          total_donors: 5,
          total_organizations: 2,
          verified_organizations: 1,
          pending_organizations: 1,
          total_donations: 4,
          pending_donations: 2,
          completed_donations: 1,
          active_needs: 2,
          fulfilled_needs: 0,
          offers_sent: 1,
          offers_accepted: 0,
          payments_awaiting_verification: 1,
        },
        donations_over_time: [],
        donation_status: [],
        donation_category: [],
        org_verification: [],
        offer_outcomes: [],
        needs_status: [],
        demo_data: {},
      };
    }
    return {};
  });

  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <NotificationProvider>
          <Routes>
            <Route element={<DashboardShell />}>
              <Route path="/dashboard" element={<DonorDashboardPage />} />
              <Route path="/donations" element={<div>Donations List Destination</div>} />
              <Route path="/donations/:id" element={<div>Donation Detail Destination</div>} />
              <Route path="/organizations" element={<div>Public Orgs Directory</div>} />
              <Route path="/organization" element={<OrgDashboardPage />} />
              <Route path="/organization/offers" element={<div>Org Offers Destination</div>} />
              <Route path="/organization/payments" element={<div>Org Payments Destination</div>} />
              <Route path="/admin" element={<AdminAnalyticsPage />} />
              <Route path="/admin/organizations/:id" element={<div>Admin Org Detail Destination</div>} />
              <Route path="/admin/payments" element={<div>Admin Payments Destination</div>} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>
            <Route path="/" element={<div>Landing Home</div>} />
          </Routes>
        </NotificationProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 0 });
  apiMocks.listNotifications.mockResolvedValue({
    items: [],
    total: 0,
    unread: 0,
    page: 1,
    page_size: 10,
  });
  apiMocks.markNotificationRead.mockResolvedValue({ message: "Marked as read" });
  apiMocks.markAllNotificationsRead.mockResolvedValue({ message: "Marked all as read" });
  apiMocks.donationSummary.mockResolvedValue({
    active: 1,
    accepted: 0,
    completed: 0,
    total: 1,
  });
  apiMocks.listMyDonations.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    page_size: 5,
  });
  apiMocks.getMyOrganization.mockResolvedValue({
    id: "org-1",
    name: "Hope Shelter Trust",
    org_type: "ngo",
    description: "Serving families",
    address: "Main Street",
    contact_email: "hope@example.org",
    contact_phone: "9999999999",
    representative_name: "Rep",
    verification_status: "verified",
    rejection_reason: null,
    upi_status: "approved",
    verified_at: "2026-11-01T00:00:00Z",
    created_at: "2026-10-30T00:00:00Z",
    has_document: true,
    latitude: null,
    longitude: null,
  });
  apiMocks.listMyNeeds.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  apiMocks.listMyOffers.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("NotificationProvider shared state", () => {
  it("loads initial unread count, handles mark read/all, refresh, logout cleanup, and user switching", async () => {
    const user = userEvent.setup();
    const donorItems = [
      makeNotification("n1", { title: "Donor Update 1" }),
      makeNotification("n2", { title: "Donor Update 2" }),
    ];
    const orgItems = [
      makeNotification("o1", {
        title: "Org Offer Received",
        link: "/organization/offers",
      }),
    ];

    let activeBackendUser: User = DONOR_USER;
    apiMocks.apiFetch.mockImplementation(async (path: string) => {
      if (path === "/api/auth/me") return activeBackendUser;
      if (path === "/api/auth/login") {
        activeBackendUser = ORG_USER;
        return { access_token: "org-jwt", user: ORG_USER };
      }
      return {};
    });

    apiMocks.getUnreadNotificationCount.mockImplementation(async () =>
      activeBackendUser.id === DONOR_USER.id ? { unread: 2 } : { unread: 1 },
    );
    apiMocks.listNotifications.mockImplementation(async () =>
      activeBackendUser.id === DONOR_USER.id
        ? { items: donorItems, total: 2, unread: 2, page: 1, page_size: 10 }
        : { items: orgItems, total: 1, unread: 1, page: 1, page_size: 10 },
    );

    localStorage.setItem("seva_token", "donor-jwt");

    function Probe() {
      const { user: authUser, login, logout } = useAuth();
      const {
        notifications,
        unreadCount,
        markAsRead,
        markAllAsRead,
        refreshNotifications,
        error,
      } = useNotifications();
      return (
        <div>
          <span data-testid="auth-user">{authUser?.id ?? "none"}</span>
          <span data-testid="unread-count">{unreadCount}</span>
          <span data-testid="titles">{notifications.map((n) => n.title).join(",")}</span>
          <span data-testid="error">{error ?? ""}</span>
          <button type="button" onClick={() => void markAsRead("n1")}>
            MarkOne
          </button>
          <button type="button" onClick={() => void markAllAsRead()}>
            MarkAll
          </button>
          <button type="button" onClick={() => void refreshNotifications()}>
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void login("org1@seva.example", "password123")}
          >
            SwitchToOrg
          </button>
          <button type="button" onClick={() => logout()}>
            LogoutBtn
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <NotificationProvider>
            <Probe />
          </NotificationProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("unread-count")).toHaveTextContent("2"));
    expect(screen.getByTestId("titles")).toHaveTextContent("Donor Update 1,Donor Update 2");

    // Mark one updates shared count immediately
    await user.click(screen.getByRole("button", { name: "MarkOne" }));
    await waitFor(() => expect(screen.getByTestId("unread-count")).toHaveTextContent("1"));
    expect(apiMocks.markNotificationRead).toHaveBeenCalledWith("n1");

    // Mark all zeroes count
    await user.click(screen.getByRole("button", { name: "MarkAll" }));
    await waitFor(() => expect(screen.getByTestId("unread-count")).toHaveTextContent("0"));
    expect(apiMocks.markAllNotificationsRead).toHaveBeenCalledTimes(1);

    // Switch user clears donor notifications and fetches org notifications cleanly
    await user.click(screen.getByRole("button", { name: "SwitchToOrg" }));
    await waitFor(() => expect(screen.getByTestId("auth-user")).toHaveTextContent("org-user-1"));
    await waitFor(() => expect(screen.getByTestId("unread-count")).toHaveTextContent("1"));
    expect(screen.getByTestId("titles")).toHaveTextContent("Org Offer Received");
    expect(screen.getByTestId("titles")).not.toHaveTextContent("Donor Update 1");

    // Logout clears state immediately
    await user.click(screen.getByRole("button", { name: "LogoutBtn" }));
    await waitFor(() => expect(screen.getByTestId("auth-user")).toHaveTextContent("none"));
    expect(screen.getByTestId("unread-count")).toHaveTextContent("0");
    expect(screen.getByTestId("titles")).toHaveTextContent("");
  });

  it("refreshes on polling, visibility/focus changes, debounced mutations, and recovers from 503", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.setItem("seva_token", "jwt-token");
    apiMocks.apiFetch.mockResolvedValue(DONOR_USER);

    let unreadServer = 1;
    apiMocks.getUnreadNotificationCount.mockImplementation(async () => ({
      unread: unreadServer,
    }));
    apiMocks.listNotifications.mockImplementation(async () => ({
      items: [makeNotification("n1")],
      total: unreadServer,
      unread: unreadServer,
      page: 1,
      page_size: 10,
    }));

    function Probe() {
      const { unreadCount, error, refreshNotifications } = useNotifications();
      return (
        <div>
          <span data-testid="count">{unreadCount}</span>
          <span data-testid="err">{error ?? ""}</span>
          <button type="button" onClick={() => void refreshNotifications()}>
            Retry
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <NotificationProvider>
            <Probe />
          </NotificationProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("1"));

    // Periodic poll at 60s when visible updates unread count
    unreadServer = 3;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("3"));

    // Hidden tab pauses polling
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    const callsWhileVisible = apiMocks.getUnreadNotificationCount.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(apiMocks.getUnreadNotificationCount.mock.calls.length).toBe(callsWhileVisible);

    // Tab becomes visible again -> resumes and refreshes
    unreadServer = 4;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("4"));

    // Debounced mutation refresh
    unreadServer = 5;
    await act(async () => {
      emitMutationRefresh("/api/donations");
      emitMutationRefresh("/api/offers/initiate/1");
      await vi.advanceTimersByTimeAsync(300);
    });
    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("5"));

    // Transient 503 shows retryable error and recovers cleanly
    apiMocks.listNotifications.mockRejectedValueOnce(new ApiError(503, "Service unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.getByTestId("err")).toHaveTextContent(/waking up|unavailable/i),
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("err")).toHaveTextContent(""));
  });
});

describe("Bell dropdown in DashboardShell", () => {
  it("supports open/close, Escape key, 99+ cap, latest 5 items, mark read, and View all link", async () => {
    const user = userEvent.setup();
    const sixItems = Array.from({ length: 6 }, (_, i) =>
      makeNotification(`b-${i + 1}`, {
        title: `Bell Item ${i + 1}`,
        body: `Message ${i + 1}`,
        read: i === 1,
        link: `/donations/don-${i + 1}`,
      }),
    );

    apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 120 });
    apiMocks.listNotifications.mockResolvedValue({
      items: sixItems,
      total: 120,
      unread: 120,
      page: 1,
      page_size: 10,
    });

    renderWithProviders(DONOR_USER, ["/dashboard"]);

    const bellButton = await screen.findByRole("button", {
      name: "Notifications (120 unread)",
    });
    expect(screen.getByTestId("bell-unread-badge")).toHaveTextContent("99+");

    await user.click(bellButton);
    const dialog = await screen.findByRole("dialog", { name: "Recent notifications" });
    expect(within(dialog).getByText("Bell Item 1")).toBeInTheDocument();
    expect(within(dialog).getByText("Bell Item 5")).toBeInTheDocument();
    expect(within(dialog).queryByText("Bell Item 6")).not.toBeInTheDocument();

    // Quick mark-read decrements count from 120 to 119
    await user.click(
      within(dialog).getByRole("button", { name: "Mark Bell Item 1 as read" }),
    );
    await waitFor(() => expect(apiMocks.markNotificationRead).toHaveBeenCalledWith("b-1"));

    // View all link exists inside dropdown
    expect(
      within(dialog).getByRole("link", { name: "View all notifications" }),
    ).toHaveAttribute("href", "/notifications");

    // Escape closes dropdown and restores focus to bell button
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Recent notifications" }),
    ).not.toBeInTheDocument();
    expect(bellButton).toHaveFocus();
  });
});

describe("Notification centre (NotificationsPage)", () => {
  it("supports All/Unread tabs, Load more pagination, empty/error states, and shared badge sync", async () => {
    const user = userEvent.setup();
    const page1 = Array.from({ length: 10 }, (_, i) =>
      makeNotification(`p1-${i + 1}`, {
        title: `Notification Page1-${i + 1}`,
        read: i > 1,
      }),
    );
    const page2 = [
      makeNotification("p2-1", { title: "Notification Page2-1", read: true }),
    ];

    apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 2 });
    apiMocks.listNotifications.mockImplementation(
      async (params?: { page?: number; unread_only?: boolean }) => {
        if (params?.unread_only) {
          return {
            items: page1.slice(0, 2),
            total: 2,
            unread: 2,
            page: 1,
            page_size: 10,
          };
        }
        if (params?.page === 2) {
          return {
            items: page2,
            total: 11,
            unread: 2,
            page: 2,
            page_size: 10,
          };
        }
        return {
          items: page1,
          total: 11,
          unread: 2,
          page: 1,
          page_size: 10,
        };
      },
    );

    renderWithProviders(DONOR_USER, ["/notifications"]);

    expect(await screen.findByText("Notification Page1-1")).toBeInTheDocument();
    const loadMoreBtn = screen.getByRole("button", { name: "Load more" });
    await user.click(loadMoreBtn);
    expect(await screen.findByText("Notification Page2-1")).toBeInTheDocument();

    // Unread filter tab queries unread_only=true and syncs badge on mark read
    await user.click(screen.getByRole("tab", { name: /Unread/i }));
    await waitFor(() =>
      expect(apiMocks.listNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ unread_only: true }),
      ),
    );
    expect(screen.queryByText("Notification Page1-3")).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Mark read" })[0]);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Notifications (1 unread)" }),
      ).toBeInTheDocument(),
    );

    // Mark remaining unread -> displays unread empty state
    await user.click(screen.getByRole("button", { name: /Mark all read \(1\)/i }));
    expect(await screen.findByText("No unread notifications")).toBeInTheDocument();
  });

  it("shows error state and retries cleanly", async () => {
    const user = userEvent.setup();
    apiMocks.listNotifications.mockRejectedValueOnce(new ApiError(503, "Cold start"));
    renderWithProviders(DONOR_USER, ["/notifications"]);

    expect(await screen.findByText(/waking up|unavailable/i)).toBeInTheDocument();

    apiMocks.listNotifications.mockResolvedValueOnce({
      items: [makeNotification("rec-1", { title: "Recovered Notification" })],
      total: 1,
      unread: 1,
      page: 1,
      page_size: 10,
    });
    await user.click(screen.getByRole("button", { name: /Try again|Retry/i }));
    expect(await screen.findByText("Recovered Notification")).toBeInTheDocument();
  });

  it("keeps bell preview synchronized via All filter even when Unread filter is active", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    let serverUnread = 1;
    let serverAllItems: AppNotification[] = [
      makeNotification("old-unread", { title: "Existing Unread", read: false }),
      makeNotification("old-read", { title: "Existing Read", read: true }),
    ];

    apiMocks.getUnreadNotificationCount.mockImplementation(async () => ({
      unread: serverUnread,
    }));
    apiMocks.listNotifications.mockImplementation(
      async (params?: { page?: number; page_size?: number; unread_only?: boolean }) => {
        const unreadItems = serverAllItems.filter((item) => !item.read);
        if (params?.unread_only) {
          return {
            items: unreadItems,
            total: unreadItems.length,
            unread: serverUnread,
            page: 1,
            page_size: params?.page_size ?? 10,
          };
        }
        return {
          items: serverAllItems.slice(0, params?.page_size ?? 10),
          total: serverAllItems.length,
          unread: serverUnread,
          page: 1,
          page_size: params?.page_size ?? 10,
        };
      },
    );

    renderWithProviders(DONOR_USER, ["/notifications"]);

    // Initially All tab displays both unread and read notifications.
    expect(await screen.findByText("Existing Unread")).toBeInTheDocument();
    expect(screen.getByText("Existing Read")).toBeInTheDocument();

    // 1. Select Unread filter -> page hides Existing Read.
    await user.click(screen.getByRole("tab", { name: /Unread/i }));
    await waitFor(() =>
      expect(screen.queryByText("Existing Read")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Existing Unread")).toBeInTheDocument();

    // 2. New notification arrives on the server while Unread tab stays active.
    serverUnread = 2;
    serverAllItems = [
      makeNotification("fresh-unread", { title: "Fresh Arrival Alert", read: false }),
      ...serverAllItems,
    ];

    // 3. Trigger refresh via debounced workflow mutation (and open bell preview).
    await act(async () => {
      emitMutationRefresh("/api/donations");
      await vi.advanceTimersByTimeAsync(300);
    });

    // 4 & 5. Confirm unread count updates AND bell preview shows the new notification using All filter.
    const bellBtn = await screen.findByRole("button", {
      name: "Notifications (2 unread)",
    });
    expect(screen.getByTestId("bell-unread-badge")).toHaveTextContent("2");

    await user.click(bellBtn);
    const dialog = await screen.findByRole("dialog", { name: "Recent notifications" });
    expect(within(dialog).getByText("Fresh Arrival Alert")).toBeInTheDocument();
    expect(within(dialog).getByText("Existing Unread")).toBeInTheDocument();
    expect(within(dialog).getByText("Existing Read")).toBeInTheDocument();

    // Close bell with Escape before checking tabs.
    await user.keyboard("{Escape}");

    // 6. Unread tab still shows ONLY unread items; switching back to All shows both read & unread.
    expect(screen.getByText("Fresh Arrival Alert")).toBeInTheDocument();
    expect(screen.getByText("Existing Unread")).toBeInTheDocument();
    expect(screen.queryByText("Existing Read")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^All$/i }));
    expect(await screen.findByText("Existing Read")).toBeInTheDocument();
    expect(screen.getByText("Fresh Arrival Alert")).toBeInTheDocument();
  });
});

describe("Notification navigation security and role guards", () => {
  it("accepts role-valid paths (including query strings) and rejects unsafe or restricted links", () => {
    expect(resolveSafeNotificationLink("/donations/d-1", "donor").path).toBe("/donations/d-1");
    expect(resolveSafeNotificationLink("/organizations?need=need-9", "donor").path).toBe(
      "/organizations?need=need-9",
    );
    expect(resolveSafeNotificationLink("/organization/offers", "organization").path).toBe(
      "/organization/offers",
    );
    expect(resolveSafeNotificationLink("/admin/organizations/org-2", "admin").path).toBe(
      "/admin/organizations/org-2",
    );

    expect(resolveSafeNotificationLink("https://evil.example/x", "donor")).toMatchObject({
      path: null,
      reason: "invalid",
    });
    expect(resolveSafeNotificationLink("javascript:alert(1)", "donor")).toMatchObject({
      path: null,
      reason: "invalid",
    });
    expect(resolveSafeNotificationLink("//evil.example/x", "donor")).toMatchObject({
      path: null,
      reason: "invalid",
    });
    expect(resolveSafeNotificationLink("/admin/organizations/1", "donor")).toMatchObject({
      path: null,
      reason: "forbidden",
      fallbackPath: "/dashboard",
    });
    expect(resolveSafeNotificationLink("/donations/1", "organization")).toMatchObject({
      path: null,
      reason: "forbidden",
      fallbackPath: "/organization",
    });
  });

  it("navigates safely from clickable notifications in Donor, Org, and Admin dashboards", async () => {
    const user = userEvent.setup();

    // 1. Donor dashboard preview -> navigates to /donations/don-42
    apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 1 });
    apiMocks.listNotifications.mockResolvedValue({
      items: [
        makeNotification("dn-1", {
          title: "Offer accepted for winter coats",
          link: "/donations/don-42",
        }),
        makeNotification("dn-2", { title: "Item 2", link: "/donations" }),
        makeNotification("dn-3", { title: "Item 3", link: "/donations" }),
        makeNotification("dn-4", { title: "Item 4 beyond 3", link: "/donations" }),
      ],
      total: 4,
      unread: 1,
      page: 1,
      page_size: 10,
    });
    const donorView = renderWithProviders(DONOR_USER, ["/dashboard"]);
    expect(await screen.findByText("Offer accepted for winter coats")).toBeInTheDocument();
    expect(screen.queryByText("Item 4 beyond 3")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Offer accepted for winter coats/i }),
    );
    expect(await screen.findByText("Donation Detail Destination")).toBeInTheDocument();
    donorView.unmount();

    // 2. Organization dashboard compact summary -> navigates to /organization/offers
    apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 1 });
    apiMocks.listNotifications.mockResolvedValue({
      items: [
        makeNotification("on-1", {
          type: "offer_received",
          title: "New offer from donor",
          link: "/organization/offers",
        }),
      ],
      total: 1,
      unread: 1,
      page: 1,
      page_size: 10,
    });
    const orgView = renderWithProviders(ORG_USER, ["/organization"]);
    expect(await screen.findByText("Organization notifications")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /New offer from donor/i }));
    expect(await screen.findByText("Org Offers Destination")).toBeInTheDocument();
    orgView.unmount();

    // 3. Admin dashboard compact summary -> navigates to /admin/organizations/org-77
    apiMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 1 });
    apiMocks.listNotifications.mockResolvedValue({
      items: [
        makeNotification("an-1", {
          type: "org_application_submitted",
          title: "New organization application",
          link: "/admin/organizations/org-77",
        }),
      ],
      total: 1,
      unread: 1,
      page: 1,
      page_size: 10,
    });
    renderWithProviders(ADMIN_USER, ["/admin"]);
    expect(await screen.findByText("Admin activity notifications")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /New organization application/i }));
    expect(await screen.findByText("Admin Org Detail Destination")).toBeInTheDocument();
  });
});

describe("Timestamp UTC formatting utilities", () => {
  it("parses UTC Z timestamps without double offset and formats relative + invalid fallback", () => {
    const now = new Date("2026-12-07T12:00:00Z");

    const parsedZ = parseUtcTimestamp("2026-12-07T11:55:00Z");
    expect(parsedZ?.toISOString()).toBe("2026-12-07T11:55:00.000Z");

    expect(formatNotificationRelativeTime("2026-12-07T11:59:45Z", now)).toBe("Just now");
    expect(formatNotificationRelativeTime("2026-12-07T11:55:00Z", now)).toBe(
      "5 minutes ago",
    );
    expect(formatNotificationRelativeTime("2026-12-06T12:00:00Z", now)).toBe("Yesterday");
    expect(formatNotificationRelativeTime("not-a-timestamp", now)).toBe(
      "Time unavailable",
    );
    expect(formatNotificationFullDateTime(null)).toBe("Unknown time");
  });
});
