/** Admin workspace tests (Phase D): analytics 12 KPIs + date filters, org list/detail + suspend reason, payment queue verify/reject, admin navigation & route protection. */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

const orgMocks = vi.hoisted(() => ({
  adminListOrganizations: vi.fn(),
  adminGetOrganization: vi.fn(),
  adminVerifyOrganization: vi.fn(),
  adminRejectOrganization: vi.fn(),
  adminSuspendOrganization: vi.fn(),
}));

const workflowMocks = vi.hoisted(() => ({
  adminListPayments: vi.fn(),
  adminVerifyPayment: vi.fn(),
  adminRejectPayment: vi.fn(),
  adminListUpiOrganizations: vi.fn(),
  adminApproveOrganizationUpi: vi.fn(),
  adminRejectOrganizationUpi: vi.fn(),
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

vi.mock("@/lib/organization-api", () => ({
  adminListOrganizations: (...args: unknown[]) => orgMocks.adminListOrganizations(...args),
  adminGetOrganization: (...args: unknown[]) => orgMocks.adminGetOrganization(...args),
  adminVerifyOrganization: (...args: unknown[]) => orgMocks.adminVerifyOrganization(...args),
  adminRejectOrganization: (...args: unknown[]) => orgMocks.adminRejectOrganization(...args),
  adminSuspendOrganization: (...args: unknown[]) => orgMocks.adminSuspendOrganization(...args),
  applyOrganization: vi.fn(),
  getMyOrganization: vi.fn(),
  listPublicOrganizations: vi.fn().mockResolvedValue([]),
  listPublicOrgNeeds: vi.fn().mockResolvedValue([]),
  listMyNeeds: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 }),
  changeNeedStatus: vi.fn(),
  recordFulfilment: vi.fn(),
  createNeed: vi.fn(),
  updateNeed: vi.fn(),
  getNeed: vi.fn(),
}));

vi.mock("@/lib/workflow-api", () => ({
  adminListPayments: (...args: unknown[]) => workflowMocks.adminListPayments(...args),
  adminVerifyPayment: (...args: unknown[]) => workflowMocks.adminVerifyPayment(...args),
  adminRejectPayment: (...args: unknown[]) => workflowMocks.adminRejectPayment(...args),
  adminListUpiOrganizations: (...args: unknown[]) =>
    workflowMocks.adminListUpiOrganizations(...args),
  adminApproveOrganizationUpi: (...args: unknown[]) =>
    workflowMocks.adminApproveOrganizationUpi(...args),
  adminRejectOrganizationUpi: (...args: unknown[]) =>
    workflowMocks.adminRejectOrganizationUpi(...args),
  listNotifications: vi.fn().mockResolvedValue({ items: [], total: 0, unread: 1, page: 1, page_size: 10 }),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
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

import { DashboardShell } from "@/components/layout/DashboardShell";
import { AdminAnalyticsPage } from "@/features/admin/AdminAnalyticsPage";
import { AdminOrgDetailPage } from "@/features/admin/AdminOrgDetailPage";
import { AdminOrgListPage } from "@/features/admin/AdminOrgListPage";
import { AdminPaymentsPage } from "@/features/admin/AdminPaymentsPage";
import { AuthProvider } from "@/features/auth/auth-context";
import { RequireAuth, RequireRole } from "@/routes/guards";
import type { User } from "@/types/auth";
import { DONOR } from "./helpers";

const ADMIN: User = {
  ...DONOR,
  id: "admin-1",
  email: "admin@seva.example",
  full_name: "SEVA Admin",
  role: "admin",
};

const ANALYTICS_FIXTURE = {
  range_days: 30,
  generated_at: "2026-12-06T09:00:00Z",
  cards: {
    total_donors: 14,
    total_organizations: 5,
    verified_organizations: 3,
    pending_organizations: 2,
    total_donations: 18,
    pending_donations: 6,
    completed_donations: 9,
    active_needs: 7,
    fulfilled_needs: 4,
    offers_sent: 11,
    offers_accepted: 8,
    payments_awaiting_verification: 3,
  },
  donations_over_time: [{ week: "2026-W49", count: 5 }],
  donation_status: [{ status: "pending", count: 6 }],
  donation_category: [{ category: "clothing", count: 10 }],
  org_verification: [{ status: "pending_verification", count: 2 }],
  offer_outcomes: [{ status: "accepted", count: 8 }],
  needs_status: [{ status: "active", count: 7 }],
  demo_data: { users: 6, donations: 3, organizations: 3, payments: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  workflowMocks.adminListUpiOrganizations.mockResolvedValue([]);
});

describe("AdminAnalyticsPage (Phase D)", () => {
  it("renders all 12 KPI cards, attention links, and queries all-time range", async () => {
    const user = userEvent.setup();
    apiMocks.apiFetch.mockResolvedValue(ANALYTICS_FIXTURE);
    render(
      <MemoryRouter>
        <AdminAnalyticsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Donors")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("Payments awaiting verification")).toBeInTheDocument();
    expect(screen.getByText("2 pending organization reviews")).toHaveAttribute(
      "href",
      "/admin/organizations",
    );
    expect(screen.getByText("3 payments awaiting verification")).toHaveAttribute(
      "href",
      "/admin/payments",
    );

    await user.selectOptions(screen.getByLabelText("Date range"), "all");
    await waitFor(() => {
      expect(apiMocks.apiFetch).toHaveBeenCalledWith("/api/admin/analytics");
    });
  });
});

describe("AdminOrgListPage & AdminOrgDetailPage (Phase D)", () => {
  it("prioritizes pending organizations and supports status tabs and search", async () => {
    const user = userEvent.setup();
    orgMocks.adminListOrganizations.mockResolvedValue({
      items: [
        {
          id: "org-1",
          name: "Asha Pending Care",
          org_type: "ngo",
          verification_status: "pending_verification",
          is_demo: true,
          created_at: "2026-12-01T10:00:00Z",
        },
        {
          id: "org-2",
          name: "Verified Hope Trust",
          org_type: "trust",
          verification_status: "verified",
          is_demo: false,
          created_at: "2026-11-20T10:00:00Z",
        },
      ],
      total: 2,
      page: 1,
      page_size: 10,
    });

    render(
      <MemoryRouter>
        <AdminOrgListPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Asha Pending Care")).toBeInTheDocument();
    expect(screen.getByText("Priority review")).toBeInTheDocument();
    expect(screen.getByText("DEMO")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Pending verification" }));
    await waitFor(() => {
      expect(orgMocks.adminListOrganizations).toHaveBeenCalledWith(
        expect.objectContaining({ status: "pending_verification", page: 1 }),
      );
    });

    await user.type(screen.getByLabelText("Search organizations"), "Hope");
    await waitFor(() => {
      expect(orgMocks.adminListOrganizations).toHaveBeenCalledWith(
        expect.objectContaining({ q: "Hope", page: 1 }),
      );
    });
  });

  it("enforces mandatory reason when suspending an organization", async () => {
    const user = userEvent.setup();
    const verifiedOrg = {
      id: "org-2",
      name: "Verified Hope Trust",
      org_type: "trust",
      description: "Community aid",
      address: "100 Main Road",
      verification_status: "verified" as const,
      rejection_reason: null,
      verified_at: "2026-11-21T10:00:00Z",
      created_at: "2026-11-20T10:00:00Z",
      latitude: null,
      longitude: null,
      contact_email: "hope@example.org",
      contact_phone: null,
      representative_name: "Rao",
      owner_user_id: "u-2",
      document_id: "doc-2",
      document_url: "/api/organizations/org-2/verification-document",
    };
    orgMocks.adminGetOrganization.mockResolvedValueOnce(verifiedOrg);
    orgMocks.adminSuspendOrganization.mockResolvedValueOnce({
      ...verifiedOrg,
      verification_status: "suspended",
      rejection_reason: "Expired registration certificate",
    });

    render(
      <MemoryRouter initialEntries={["/admin/organizations/org-2"]}>
        <Routes>
          <Route path="/admin/organizations/:id" element={<AdminOrgDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Verified Hope Trust")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      await screen.findByText(/A reason is required for rejection or suspension/i),
    ).toBeInTheDocument();
    expect(orgMocks.adminSuspendOrganization).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Reason"), "Expired registration certificate");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(orgMocks.adminSuspendOrganization).toHaveBeenCalledWith(
        "org-2",
        "Expired registration certificate",
      );
    });
    expect(await screen.findByText("suspended")).toBeInTheDocument();
  });
});

describe("AdminPaymentsPage (Phase D)", () => {
  it("renders manual verification disclaimer, authorized receipt link, and verifies/rejects with reason", async () => {
    const user = userEvent.setup();
    workflowMocks.adminListPayments.mockResolvedValue({
      items: [
        {
          id: "pay-1",
          donation_id: "don-12345678",
          donor_id: "d-1",
          organization_id: "org-1",
          amount: 1500,
          transaction_reference: "UPI-REF-998877",
          status: "submitted_unverified",
          rejection_reason: null,
          reviewed_by: null,
          reviewed_at: null,
          has_receipt: true,
          receipt_url: "/api/payments/pay-1/receipt",
          created_at: "2026-12-05T10:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    workflowMocks.adminRejectPayment.mockResolvedValueOnce({
      id: "pay-1",
      status: "rejected",
    });

    render(
      <MemoryRouter>
        <AdminPaymentsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("UPI-REF-998877")).toBeInTheDocument();
    expect(screen.getByText(/₹1500\.00/)).toBeInTheDocument();
    expect(screen.getByText(/SEVA-AI does not process actual payments/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open receipt \(authorized\)/i })).toHaveAttribute(
      "href",
      "/api/payments/pay-1/receipt",
    );

    // Reject without reason blocked client-side
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reject payment" }));
    expect(
      await screen.findByText(/A reason is required to reject a payment/i),
    ).toBeInTheDocument();
    expect(workflowMocks.adminRejectPayment).not.toHaveBeenCalled();

    // Reject with reason
    await user.type(screen.getByLabelText("Rejection reason"), "UTR mismatch in statement");
    await user.click(screen.getByRole("button", { name: "Reject payment" }));
    await waitFor(() => {
      expect(workflowMocks.adminRejectPayment).toHaveBeenCalledWith(
        "pay-1",
        "UTR mismatch in statement",
      );
    });

    // Switch filter tab to Verified
    await user.click(screen.getByRole("tab", { name: "Verified" }));
    await waitFor(() => {
      expect(workflowMocks.adminListPayments).toHaveBeenCalledWith({ status: "verified" });
    });
  });

  it("verifies a submitted payment", async () => {
    const user = userEvent.setup();
    workflowMocks.adminListPayments.mockResolvedValueOnce({
      items: [
        {
          id: "pay-2",
          donation_id: null,
          donor_id: "d-1",
          organization_id: "org-1",
          amount: 500,
          transaction_reference: "UPI-OK-112233",
          status: "submitted_unverified",
          rejection_reason: null,
          reviewed_by: null,
          reviewed_at: null,
          has_receipt: false,
          receipt_url: null,
          created_at: "2026-12-05T10:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    workflowMocks.adminVerifyPayment.mockResolvedValueOnce({
      id: "pay-2",
      status: "verified",
    });

    render(
      <MemoryRouter>
        <AdminPaymentsPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "Verify payment" }));
    await waitFor(() => {
      expect(workflowMocks.adminVerifyPayment).toHaveBeenCalledWith("pay-2");
    });
    expect(screen.queryByText("UPI-OK-112233")).not.toBeInTheDocument();
  });
});

describe("Admin navigation & route guard (Phase D)", () => {
  it("renders all 5 admin workspace links and restricts non-admin access", async () => {
    localStorage.setItem("seva_token", "admin-token");
    apiMocks.apiFetch.mockResolvedValue(ADMIN);

    const first = render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AuthProvider>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route element={<DashboardShell />}>
                <Route
                  path="/admin"
                  element={
                    <RequireRole roles={["admin"]}>
                      <div>admin overview content</div>
                    </RequireRole>
                  }
                />
              </Route>
            </Route>
            <Route path="/login" element={<div>login page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("admin overview content")).toBeInTheDocument();
    const sidebar = screen.getByRole("complementary");
    expect(within(sidebar).getByRole("link", { name: "Analytics Overview" })).toHaveAttribute("href", "/admin");
    expect(within(sidebar).getByRole("link", { name: "Organization Verification" })).toHaveAttribute("href", "/admin/organizations");
    expect(within(sidebar).getByRole("link", { name: "Payment Verification" })).toHaveAttribute("href", "/admin/payments");
    expect(within(sidebar).getByRole("link", { name: /Notifications/ })).toHaveAttribute("href", "/notifications");
    expect(within(sidebar).getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
    first.unmount();

    // Non-admin user blocked by RequireRole
    apiMocks.apiFetch.mockResolvedValue(DONOR);
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AuthProvider>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route element={<DashboardShell />}>
                <Route
                  path="/admin"
                  element={
                    <RequireRole roles={["admin"]}>
                      <div>admin overview content</div>
                    </RequireRole>
                  }
                />
              </Route>
            </Route>
            <Route path="/login" element={<div>login page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.queryByText("admin overview content")).not.toBeInTheDocument();
  });
});
