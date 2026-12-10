/** Admin Organization UPI Setup Verification & Donor Payment Separation tests. */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

const workflowMocks = vi.hoisted(() => ({
  adminListUpiOrganizations: vi.fn(),
  adminApproveOrganizationUpi: vi.fn(),
  adminRejectOrganizationUpi: vi.fn(),
  adminListPayments: vi.fn(),
  adminVerifyPayment: vi.fn(),
  adminRejectPayment: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  TOKEN_STORAGE_KEY: "seva_token",
  getStoredToken: () => localStorage.getItem("seva_token"),
  setStoredToken: (token: string | null) => {
    if (token) localStorage.setItem("seva_token", token);
    else localStorage.removeItem("seva_token");
  },
  resolveApiUrl: (path: string) => path,
  getApiOrigin: () => null,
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
  adminListUpiOrganizations: (...args: unknown[]) =>
    workflowMocks.adminListUpiOrganizations(...args),
  adminApproveOrganizationUpi: (...args: unknown[]) =>
    workflowMocks.adminApproveOrganizationUpi(...args),
  adminRejectOrganizationUpi: (...args: unknown[]) =>
    workflowMocks.adminRejectOrganizationUpi(...args),
  adminListPayments: (...args: unknown[]) => workflowMocks.adminListPayments(...args),
  adminVerifyPayment: (...args: unknown[]) => workflowMocks.adminVerifyPayment(...args),
  adminRejectPayment: (...args: unknown[]) => workflowMocks.adminRejectPayment(...args),
  getUnreadNotificationCount: (...args: unknown[]) =>
    workflowMocks.getUnreadNotificationCount(...args),
  listNotifications: (...args: unknown[]) => workflowMocks.listNotifications(...args),
  markNotificationRead: (...args: unknown[]) => workflowMocks.markNotificationRead(...args),
  markAllNotificationsRead: (...args: unknown[]) =>
    workflowMocks.markAllNotificationsRead(...args),
  initiateOffer: vi.fn(),
  listMyOffers: vi.fn(),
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
}));

vi.mock("@/components/dashboard/ProtectedImage", () => ({
  ProtectedImage: ({ alt, src }: { alt: string; src: string | null }) => (
    <img alt={alt} src={src ?? ""} data-testid="protected-qr-img" />
  ),
  openAuthorizedUrl: vi.fn().mockResolvedValue(true),
}));

import { DashboardShell } from "@/components/layout/DashboardShell";
import { AdminPaymentsPage } from "@/features/admin/AdminPaymentsPage";
import { AuthProvider } from "@/features/auth/auth-context";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
import { NotificationProvider } from "@/features/notifications/notification-context";
import { RequireAuth, RequireRole } from "@/routes/guards";
import type { User } from "@/types/auth";
import type { AdminUpiOrganization } from "@/types/workflow";

const ADMIN_USER: User = {
  id: "admin-1",
  email: "admin@seva.example",
  full_name: "SEVA Admin",
  role: "admin",
  status: "active",
  created_at: "2026-11-01T00:00:00Z",
};

const ORG_USER: User = {
  id: "org-user-1",
  email: "org@seva.example",
  full_name: "Org Owner",
  role: "organization",
  status: "active",
  created_at: "2026-11-01T00:00:00Z",
};

const PENDING_ORG_UPI: AdminUpiOrganization = {
  id: "org-1",
  name: "Asha Relief Trust",
  org_type: "ngo",
  verification_status: "verified",
  representative_name: "Meera Nair",
  contact_email: "asha@example.org",
  upi_id: "asharelief@okicici",
  upi_status: "pending_approval",
  has_qr: true,
  qr_url: "/api/payments/upi/organizations/org-1/qr",
  rejection_reason: null,
  submitted_at: "2026-12-10T12:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  workflowMocks.adminListUpiOrganizations.mockResolvedValue([]);
  workflowMocks.adminListPayments.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
  });
  workflowMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 0 });
  workflowMocks.listNotifications.mockResolvedValue({
    items: [],
    total: 0,
    unread: 0,
    page: 1,
    page_size: 10,
  });
  workflowMocks.markNotificationRead.mockResolvedValue({ message: "Marked as read" });
  workflowMocks.markAllNotificationsRead.mockResolvedValue({ message: "Marked all as read" });
});

describe("AdminPaymentsPage — Organization UPI Setup Review", () => {
  it("shows pending organization UPI setup with protected QR while donor payment queue remains independent and empty", async () => {
    workflowMocks.adminListUpiOrganizations.mockResolvedValue([PENDING_ORG_UPI]);

    render(
      <MemoryRouter initialEntries={["/admin/payments?tab=upi"]}>
        <AdminPaymentsPage />
      </MemoryRouter>,
    );

    const upiSection = await screen.findByRole("region", { name: /Organization UPI Setup/i });
    expect(await within(upiSection).findByText("Asha Relief Trust")).toBeInTheDocument();
    expect(within(upiSection).getByText("asharelief@okicici")).toBeInTheDocument();
    expect(within(upiSection).getByText(/Meera Nair/)).toBeInTheDocument();
    expect(within(upiSection).getByTestId("protected-qr-img")).toHaveAttribute(
      "src",
      "/api/payments/upi/organizations/org-1/qr",
    );
    expect(
      within(upiSection).getByRole("link", { name: /View QR image \(authorized\)/i }),
    ).toHaveAttribute("href", "/api/payments/upi/organizations/org-1/qr");
    expect(within(upiSection).getByRole("button", { name: "Approve UPI" })).toBeInTheDocument();
    expect(within(upiSection).getByRole("button", { name: "Reject UPI" })).toBeInTheDocument();

    // Donor payment verification remains independent with its own empty state.
    const donorSection = screen.getByRole("region", { name: /Donor Payment Verification/i });
    expect(within(donorSection).getByText("No payments with this status.")).toBeInTheDocument();
  });

  it("approves pending UPI setup, removes it from pending queue, and displays it under Approved tab", async () => {
    const user = userEvent.setup();
    let currentOrgs: AdminUpiOrganization[] = [PENDING_ORG_UPI];

    workflowMocks.adminListUpiOrganizations.mockImplementation(async (status?: string) =>
      currentOrgs.filter((item) => !status || item.upi_status === status),
    );
    workflowMocks.adminApproveOrganizationUpi.mockImplementation(async (orgId: string) => {
      currentOrgs = currentOrgs.map((item) =>
        item.id === orgId ? { ...item, upi_status: "approved" } : item,
      );
      return { id: orgId, upi_id: "asharelief@okicici", upi_status: "approved" };
    });

    render(
      <MemoryRouter initialEntries={["/admin/payments"]}>
        <AdminPaymentsPage />
      </MemoryRouter>,
    );

    const upiSection = await screen.findByRole("region", { name: /Organization UPI Setup/i });
    await user.click(await within(upiSection).findByRole("button", { name: "Approve UPI" }));

    await waitFor(() =>
      expect(workflowMocks.adminApproveOrganizationUpi).toHaveBeenCalledWith("org-1"),
    );
    expect(
      within(upiSection).getByText("No organization UPI setups with this status."),
    ).toBeInTheDocument();

    // Switch to Approved tab -> appears under Approved.
    await user.click(within(upiSection).getByRole("tab", { name: "Approved" }));
    expect(await within(upiSection).findByText("Asha Relief Trust")).toBeInTheDocument();
    expect(within(upiSection).getByText("approved")).toBeInTheDocument();
    // Donor payments queue was never touched.
    expect(workflowMocks.adminVerifyPayment).not.toHaveBeenCalled();
  });

  it("requires a reason to reject UPI setup, moves it to Rejected tab with reason, and keeps empty states clean", async () => {
    const user = userEvent.setup();
    let currentOrgs: AdminUpiOrganization[] = [PENDING_ORG_UPI];

    workflowMocks.adminListUpiOrganizations.mockImplementation(async (status?: string) =>
      currentOrgs.filter((item) => !status || item.upi_status === status),
    );
    workflowMocks.adminRejectOrganizationUpi.mockImplementation(
      async (orgId: string, reason: string) => {
        currentOrgs = currentOrgs.map((item) =>
          item.id === orgId
            ? { ...item, upi_status: "rejected", rejection_reason: reason }
            : item,
        );
        return {
          id: orgId,
          upi_id: "asharelief@okicici",
          upi_status: "rejected",
          rejection_reason: reason,
        };
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/payments"]}>
        <AdminPaymentsPage />
      </MemoryRouter>,
    );

    const upiSection = await screen.findByRole("region", { name: /Organization UPI Setup/i });
    await user.click(await within(upiSection).findByRole("button", { name: "Reject UPI" }));
    await user.click(await screen.findByRole("button", { name: "Confirm UPI rejection" }));

    expect(
      await screen.findByText(/A reason \(at least 3 characters\) is required/i),
    ).toBeInTheDocument();
    expect(workflowMocks.adminRejectOrganizationUpi).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText("UPI rejection reason"),
      "Mismatch with NGO name",
    );
    await user.click(screen.getByRole("button", { name: "Confirm UPI rejection" }));

    await waitFor(() =>
      expect(workflowMocks.adminRejectOrganizationUpi).toHaveBeenCalledWith(
        "org-1",
        "Mismatch with NGO name",
      ),
    );
    expect(
      within(upiSection).getByText("No organization UPI setups with this status."),
    ).toBeInTheDocument();

    // Switch to Rejected tab -> displays rejected setup with reason.
    await user.click(within(upiSection).getByRole("tab", { name: "Rejected UPI setups" }));
    expect(await within(upiSection).findByText("Asha Relief Trust")).toBeInTheDocument();
    expect(
      within(upiSection).getByText("Reason: Mismatch with NGO name"),
    ).toBeInTheDocument();
  });

  it("navigates from UPI setup notification to /admin/payments?tab=upi, marks notification read, and enforces admin route protection", async () => {
    const user = userEvent.setup();
    localStorage.setItem("seva_token", "admin-jwt");
    apiMocks.apiFetch.mockResolvedValue(ADMIN_USER);

    workflowMocks.getUnreadNotificationCount.mockResolvedValue({ unread: 1 });
    workflowMocks.listNotifications.mockResolvedValue({
      items: [
        {
          id: "notif-upi-1",
          type: "upi_setup_submitted",
          title: "UPI setup submitted: Asha Relief Trust",
          body: "Review and approve the organization's payment details.",
          link: "/admin/payments?tab=upi",
          read: false,
          read_at: null,
          created_at: "2026-12-10T12:00:00Z",
        },
      ],
      total: 1,
      unread: 1,
      page: 1,
      page_size: 10,
    });
    workflowMocks.adminListUpiOrganizations.mockResolvedValue([PENDING_ORG_UPI]);

    const adminRender = render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <AuthProvider>
          <NotificationProvider>
            <Routes>
              <Route element={<RequireAuth />}>
                <Route element={<DashboardShell />}>
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route
                    element={
                      <RequireRole roles={["admin"]}>
                        <Outlet />
                      </RequireRole>
                    }
                  >
                    <Route path="/admin/payments" element={<AdminPaymentsPage />} />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </NotificationProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const notifButton = await screen.findByRole("button", {
      name: /UPI setup submitted: Asha Relief Trust/i,
    });
    await user.click(notifButton);

    await waitFor(() =>
      expect(workflowMocks.markNotificationRead).toHaveBeenCalledWith("notif-upi-1"),
    );
    expect(
      await screen.findByRole("heading", { name: /Organization UPI Setup/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText("asharelief@okicici")).toBeInTheDocument();
    adminRender.unmount();

    // Non-admin organization user cannot open /admin/payments?tab=upi
    apiMocks.apiFetch.mockResolvedValue(ORG_USER);
    render(
      <MemoryRouter initialEntries={["/admin/payments?tab=upi"]}>
        <AuthProvider>
          <NotificationProvider>
            <Routes>
              <Route element={<RequireAuth />}>
                <Route element={<DashboardShell />}>
                  <Route
                    element={
                      <RequireRole roles={["admin"]}>
                        <Outlet />
                      </RequireRole>
                    }
                  >
                    <Route path="/admin/payments" element={<AdminPaymentsPage />} />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </NotificationProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.queryByText("asharelief@okicici")).not.toBeInTheDocument();
  });
});
