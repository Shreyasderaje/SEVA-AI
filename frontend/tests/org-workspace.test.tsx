/** Organization workspace tests (Phase C): overview verification states, unapplied onboarding, needs filtering/fulfilment, offer filtering/lifecycle/pickup/completion, UPI states. */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
  TOKEN_STORAGE_KEY: "seva_token",
  getStoredToken: () => localStorage.getItem("seva_token"),
  setStoredToken: () => {},
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: vi.fn().mockResolvedValue({}),
}));

const orgMocks = vi.hoisted(() => ({
  getMyOrganization: vi.fn(),
  listMyNeeds: vi.fn(),
  changeNeedStatus: vi.fn(),
  recordFulfilment: vi.fn(),
}));

const workflowMocks = vi.hoisted(() => ({
  listMyOffers: vi.fn(),
  acceptOffer: vi.fn(),
  declineOffer: vi.fn(),
  schedulePickup: vi.fn(),
  markPickedUp: vi.fn(),
  completeOffer: vi.fn(),
  getUpiSetup: vi.fn(),
  submitUpiSetup: vi.fn(),
}));

vi.mock("@/lib/organization-api", () => ({
  getMyOrganization: (...args: unknown[]) => orgMocks.getMyOrganization(...args),
  listMyNeeds: (...args: unknown[]) => orgMocks.listMyNeeds(...args),
  changeNeedStatus: (...args: unknown[]) => orgMocks.changeNeedStatus(...args),
  recordFulfilment: (...args: unknown[]) => orgMocks.recordFulfilment(...args),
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

vi.mock("@/lib/workflow-api", () => ({
  listMyOffers: (...args: unknown[]) => workflowMocks.listMyOffers(...args),
  acceptOffer: (...args: unknown[]) => workflowMocks.acceptOffer(...args),
  declineOffer: (...args: unknown[]) => workflowMocks.declineOffer(...args),
  schedulePickup: (...args: unknown[]) => workflowMocks.schedulePickup(...args),
  markPickedUp: (...args: unknown[]) => workflowMocks.markPickedUp(...args),
  completeOffer: (...args: unknown[]) => workflowMocks.completeOffer(...args),
  getUpiSetup: (...args: unknown[]) => workflowMocks.getUpiSetup(...args),
  submitUpiSetup: (...args: unknown[]) => workflowMocks.submitUpiSetup(...args),
  listNotifications: vi.fn().mockResolvedValue({ items: [], total: 0, unread: 0, page: 1, page_size: 10 }),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  initiateOffer: vi.fn(),
  listDonationOffers: vi.fn(),
  getDonationPaymentInfo: vi.fn(),
  submitPayment: vi.fn(),
  listMyPayments: vi.fn(),
  adminListPayments: vi.fn(),
  adminVerifyPayment: vi.fn(),
  adminRejectPayment: vi.fn(),
}));

import { AuthProvider } from "@/features/auth/auth-context";
import { OrgDashboardPage } from "@/features/organizations/OrgDashboardPage";
import { OrgOffersPage } from "@/features/organizations/OrgOffersPage";
import { OrgPaymentsPage } from "@/features/organizations/OrgPaymentsPage";
import type { Need } from "@/types/needs";
import type { OrganizationApplication } from "@/types/organizations";
import type { Offer } from "@/types/workflow";

const BASE_ORG: OrganizationApplication = {
  id: "org-1",
  name: "Hope Shelter Trust",
  org_type: "trust",
  description: "Community shelter",
  address: "12 Seva Road",
  verification_status: "verified",
  rejection_reason: null,
  verified_at: "2026-11-02T10:00:00Z",
  created_at: "2026-11-01T10:00:00Z",
  latitude: null,
  longitude: null,
  contact_email: "hope@example.org",
  contact_phone: null,
  representative_name: "Asha Rao",
  owner_user_id: "user-org-1",
};

const NEED_ACTIVE: Need = {
  id: "n-1",
  organization_id: "org-1",
  organization_name: "Hope Shelter Trust",
  category_id: "cat-1",
  category_code: "clothing",
  category_display_name: "Clothing",
  subcategory_id: null,
  subcategory_display_name: null,
  title: "Winter Blankets",
  description: null,
  unit: "pieces",
  quantity_required: 50,
  quantity_fulfilled: 20,
  remaining_quantity: 30,
  urgency: "high",
  required_by: null,
  status: "active",
  notes: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};

const NEED_PAUSED: Need = {
  ...NEED_ACTIVE,
  id: "n-2",
  title: "Rice Bags",
  category_display_name: "Dry Rations",
  unit: "kg",
  quantity_required: 100,
  quantity_fulfilled: 40,
  remaining_quantity: 60,
  urgency: "medium",
  status: "paused",
};

function makeOffer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: "offer-1",
    donation_id: "d-1",
    organization_id: "org-1",
    organization_name: "Hope Shelter Trust",
    status: "sent",
    score: 91.5,
    rank_at_offer: 1,
    factor_snapshot: {
      factors: { compatibility: { score: 1, weight: 0.35, weighted: 0.35 } },
      reasons: ["Active compatible need."],
      service_radius_km: 50,
      distance_km: 4.2,
    },
    reason_text: "Active compatible need.",
    decline_reason: null,
    quantity_received: null,
    pickup_date: null,
    pickup_window_start: null,
    pickup_window_end: null,
    pickup_instructions: null,
    responded_at: null,
    created_at: "2026-12-01T10:00:00Z",
    donation_title: "Warm Sweaters",
    donation_reference: "SEVA-2026-0101",
    donation_quantity: 15,
    donation_unit: "pieces",
    ...overrides,
  };
}

function renderWithRoutes(ui: React.ReactElement, initialPath = "/organization") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/organization" element={ui} />
          <Route path="/organization/offers" element={ui} />
          <Route path="/organization/payments" element={ui} />
          <Route path="/organization/apply" element={<div>apply page</div>} />
          <Route path="/organization/needs/new" element={<div>create need page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  orgMocks.listMyNeeds.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  workflowMocks.listMyOffers.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 });
});

describe("OrgDashboardPage", () => {
  it("shows unapplied state linking to /organization/apply when getMyOrganization returns 404", async () => {
    orgMocks.getMyOrganization.mockRejectedValueOnce({ status: 404 });
    renderWithRoutes(<OrgDashboardPage />);

    expect(await screen.findByText("No organization application yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start application" })).toHaveAttribute(
      "href",
      "/organization/apply",
    );
  });

  it("renders pending_verification and hides verified-only quick actions", async () => {
    orgMocks.getMyOrganization.mockResolvedValueOnce({
      ...BASE_ORG,
      verification_status: "pending_verification",
      verified_at: null,
    });
    renderWithRoutes(<OrgDashboardPage />);

    expect(await screen.findByText("Hope Shelter Trust")).toBeInTheDocument();
    expect(screen.getByText("Pending verification")).toBeInTheDocument();
    expect(screen.getByText(/Your application is awaiting admin review/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Create need/i })).not.toBeInTheDocument();
  });

  it("renders rejected state with reason", async () => {
    orgMocks.getMyOrganization.mockResolvedValueOnce({
      ...BASE_ORG,
      verification_status: "rejected",
      rejection_reason: "Unreadable trust deed PDF",
      verified_at: null,
    });
    renderWithRoutes(<OrgDashboardPage />);

    expect(await screen.findByText(/Your application was rejected/i)).toBeInTheDocument();
    expect(screen.getByText(/Unreadable trust deed PDF/)).toBeInTheDocument();
  });

  it("filters needs by status/search and records fulfilment for a verified org", async () => {
    const user = userEvent.setup();
    orgMocks.getMyOrganization.mockResolvedValueOnce(BASE_ORG);
    orgMocks.listMyNeeds.mockResolvedValueOnce({
      items: [NEED_ACTIVE, NEED_PAUSED],
      total: 2,
      page: 1,
      page_size: 50,
    });
    orgMocks.recordFulfilment.mockResolvedValueOnce({
      ...NEED_ACTIVE,
      quantity_fulfilled: 35,
      remaining_quantity: 15,
    });

    renderWithRoutes(<OrgDashboardPage />);

    expect(await screen.findByText("Winter Blankets")).toBeInTheDocument();
    expect(screen.getByText("Rice Bags")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create need/i })).toHaveAttribute(
      "href",
      "/organization/needs/new",
    );

    // Filter to Paused tab
    await user.click(screen.getByRole("tab", { name: "Paused" }));
    expect(screen.queryByText("Winter Blankets")).not.toBeInTheDocument();
    expect(screen.getByText("Rice Bags")).toBeInTheDocument();

    // Return to All and record fulfilment on Winter Blankets
    await user.click(screen.getByRole("tab", { name: "All" }));
    await user.click(screen.getAllByRole("button", { name: "Record fulfilment" })[0]);
    await user.type(screen.getByLabelText("Fulfilled quantity"), "15");
    await user.click(screen.getByRole("button", { name: "Record" }));

    await waitFor(() => {
      expect(orgMocks.recordFulfilment).toHaveBeenCalledWith("n-1", 15);
    });
    expect(await screen.findByText(/35\/50 pieces fulfilled/i)).toBeInTheDocument();
  });
});

describe("OrgOffersPage", () => {
  it("filters offers by status and search query", async () => {
    const user = userEvent.setup();
    workflowMocks.listMyOffers.mockResolvedValueOnce({
      items: [
        makeOffer({ id: "o-1", status: "sent", donation_title: "Warm Sweaters", donation_reference: "SEVA-2026-0101" }),
        makeOffer({ id: "o-2", status: "accepted", donation_title: "Rice Packets", donation_reference: "SEVA-2026-0202" }),
      ],
      total: 2,
      page: 1,
      page_size: 20,
    });

    renderWithRoutes(<OrgOffersPage />, "/organization/offers");
    expect(await screen.findByText("Warm Sweaters")).toBeInTheDocument();
    expect(screen.getByText("Rice Packets")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Accepted/i }));
    expect(screen.queryByText("Warm Sweaters")).not.toBeInTheDocument();
    expect(screen.getByText("Rice Packets")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /All/i }));
    await user.type(screen.getByLabelText("Search offers"), "0101");
    expect(screen.getByText("Warm Sweaters")).toBeInTheDocument();
    expect(screen.queryByText("Rice Packets")).not.toBeInTheDocument();
  });

  it("declines a sent offer with an optional reason", async () => {
    const user = userEvent.setup();
    workflowMocks.listMyOffers
      .mockResolvedValueOnce({ items: [makeOffer()], total: 1, page: 1, page_size: 20 })
      .mockResolvedValueOnce({
        items: [makeOffer({ status: "declined", decline_reason: "Storage full" })],
        total: 1,
        page: 1,
        page_size: 20,
      });
    workflowMocks.declineOffer.mockResolvedValueOnce({ offer: makeOffer({ status: "declined" }) });

    renderWithRoutes(<OrgOffersPage />, "/organization/offers");
    await screen.findByText("Warm Sweaters");

    await user.click(screen.getByRole("button", { name: /Decline/i }));
    await user.type(screen.getByLabelText("Decline reason (optional)"), "Storage full");
    const declineButtons = screen.getAllByRole("button", { name: "Decline" });
    await user.click(declineButtons[declineButtons.length - 1]);

    await waitFor(() => {
      expect(workflowMocks.declineOffer).toHaveBeenCalledWith("offer-1", "Storage full");
    });
  });

  it("schedules pickup, marks picked up, and completes an accepted offer", async () => {
    const user = userEvent.setup();
    const acceptedOffer = makeOffer({ status: "accepted" });
    const scheduledOffer = makeOffer({
      status: "accepted",
      pickup_date: "2026-11-15",
      pickup_window_start: "2026-11-15T10:00",
      pickup_window_end: "2026-11-15T12:00",
    });

    workflowMocks.listMyOffers.mockResolvedValueOnce({
      items: [acceptedOffer],
      total: 1,
      page: 1,
      page_size: 20,
    });
    workflowMocks.schedulePickup.mockResolvedValueOnce(scheduledOffer);
    workflowMocks.markPickedUp.mockResolvedValueOnce(scheduledOffer);
    workflowMocks.completeOffer.mockResolvedValueOnce({
      ...scheduledOffer,
      quantity_received: 15,
    });

    renderWithRoutes(<OrgOffersPage />, "/organization/offers");
    await screen.findByText("Warm Sweaters");

    // Schedule pickup
    await user.click(screen.getByRole("button", { name: "Schedule pickup" }));
    await user.click(screen.getByRole("button", { name: "Schedule" }));

    await waitFor(() => {
      expect(workflowMocks.schedulePickup).toHaveBeenCalledWith(
        "offer-1",
        expect.objectContaining({ pickup_date: "2026-11-15" }),
      );
    });

    // Mark picked up
    await user.click(await screen.findByRole("button", { name: "Mark picked up" }));
    await waitFor(() => expect(workflowMocks.markPickedUp).toHaveBeenCalledWith("offer-1"));

    // Mark completed
    await user.click(screen.getByRole("button", { name: "Mark completed" }));
    await user.type(screen.getByLabelText("Quantity received"), "15");
    await user.click(screen.getByRole("button", { name: "Complete" }));

    await waitFor(() => expect(workflowMocks.completeOffer).toHaveBeenCalledWith("offer-1", 15));
    expect(await screen.findByText(/Received: 15 pieces/i)).toBeInTheDocument();
  });
});

describe("OrgPaymentsPage", () => {
  it("shows approved status and SEVA-AI payment disclaimer", async () => {
    workflowMocks.getUpiSetup.mockResolvedValueOnce({
      upi_id: "hopeshelter@upi",
      upi_status: "approved",
      has_qr: true,
    });

    renderWithRoutes(<OrgPaymentsPage />, "/organization/payments");
    expect(await screen.findByText("Approved — visible to donors")).toBeInTheDocument();
    expect(screen.getByDisplayValue("hopeshelter@upi")).toBeInTheDocument();
    expect(screen.getByText(/SEVA-AI never processes payments/i, { selector: "p" })).toBeInTheDocument();
  });

  it("shows rejected status with rejection reason and submits updated UPI details", async () => {
    const user = userEvent.setup();
    workflowMocks.getUpiSetup.mockResolvedValueOnce({
      upi_id: "bad@upi",
      upi_status: "rejected",
      has_qr: false,
      rejection_reason: "Mismatched trust account name",
    });
    workflowMocks.submitUpiSetup.mockResolvedValueOnce({
      upi_id: "verified@sbi",
      upi_status: "pending_approval",
      has_qr: false,
    });

    renderWithRoutes(<OrgPaymentsPage />, "/organization/payments");
    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(screen.getByText(/Mismatched trust account name/)).toBeInTheDocument();

    const input = screen.getByLabelText("UPI ID");
    await user.clear(input);
    await user.type(input, "verified@sbi");
    await user.click(screen.getByRole("button", { name: "Submit for approval" }));

    await waitFor(() => {
      expect(workflowMocks.submitUpiSetup).toHaveBeenCalledWith("verified@sbi", undefined);
    });
    expect(await screen.findByText("Pending admin approval")).toBeInTheDocument();
  });
});
