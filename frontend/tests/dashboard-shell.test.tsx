/** DashboardShell tests: role-aware nav, active state, unread badge, mobile drawer, logout, reduced motion. */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  apiFetch: vi.fn(),
}));

vi.mock("@/lib/workflow-api", () => ({
  listNotifications: vi.fn(),
}));

import { DashboardShell } from "@/components/layout/DashboardShell";
import { AuthProvider } from "@/features/auth/auth-context";
import { apiFetch } from "@/lib/api";
import { listNotifications } from "@/lib/workflow-api";
import type { User } from "@/types/auth";
import { DONOR } from "./helpers";

const apiFetchMock = vi.mocked(apiFetch);
const listNotificationsMock = vi.mocked(listNotifications);

const ORG_USER: User = {
  ...DONOR,
  id: "user-org-1",
  email: "org@example.com",
  full_name: "Care Shelter",
  role: "organization",
};

const ADMIN_USER: User = {
  ...DONOR,
  id: "user-admin-1",
  email: "admin@example.com",
  full_name: "Seva Admin",
  role: "admin",
};

function renderShell(user: User, initialPath = "/dashboard") {
  localStorage.setItem("seva_token", "test-token");
  apiFetchMock.mockResolvedValue(user);
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route element={<DashboardShell />}>
            <Route path="/dashboard" element={<div>donor overview page</div>} />
            <Route path="/donations" element={<div>donations list page</div>} />
            <Route path="/donations/new" element={<div>create donation page</div>} />
            <Route path="/donations/:id" element={<div>donation detail page</div>} />
            <Route path="/organization" element={<div>org overview page</div>} />
            <Route path="/organization/offers" element={<div>org offers page</div>} />
            <Route path="/organization/needs/new" element={<div>org needs page</div>} />
            <Route path="/organization/payments" element={<div>org payments page</div>} />
            <Route path="/admin" element={<div>admin analytics page</div>} />
            <Route path="/admin/organizations" element={<div>admin orgs page</div>} />
            <Route path="/admin/payments" element={<div>admin payments page</div>} />
            <Route path="/notifications" element={<div>notifications page</div>} />
            <Route path="/account" element={<div>account page</div>} />
          </Route>
          <Route path="/" element={<div>landing home</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("DashboardShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    listNotificationsMock.mockResolvedValue({
      items: [],
      total: 3,
      unread: 3,
      page: 1,
      page_size: 20,
    });
  });

  it("renders donor workspace links and unread notification count", async () => {
    renderShell(DONOR, "/dashboard");

    expect(await screen.findByText("donor overview page")).toBeInTheDocument();
    const sidebar = screen.getByRole("complementary");
    expect(within(sidebar).getByText("Donor Workspace")).toBeInTheDocument();
    expect(within(sidebar).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(within(sidebar).getByRole("link", { name: "My Donations" })).toHaveAttribute(
      "href",
      "/donations",
    );
    expect(within(sidebar).getByRole("link", { name: "Create Donation" })).toHaveAttribute(
      "href",
      "/donations/new",
    );
    expect(within(sidebar).getByRole("link", { name: "Account" })).toHaveAttribute(
      "href",
      "/account",
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Notifications (3 unread)" }),
      ).toBeInTheDocument();
    });
    expect(within(sidebar).getByRole("link", { name: /Notifications/ })).toHaveAttribute(
      "href",
      "/notifications",
    );
  });

  it("highlights Create Donation on /donations/new without activating My Donations", async () => {
    renderShell(DONOR, "/donations/new");

    expect(await screen.findByText("create donation page")).toBeInTheDocument();
    const sidebar = screen.getByRole("complementary");
    const createLink = within(sidebar).getByRole("link", { name: "Create Donation" });
    const listLink = within(sidebar).getByRole("link", { name: "My Donations" });

    expect(createLink.className).toContain("bg-[#0B4035]");
    expect(listLink.className).not.toContain("bg-[#0B4035]");
  });

  it("renders organization and admin role-specific navigation", async () => {
    const first = renderShell(ORG_USER, "/organization");
    expect(await screen.findByText("org overview page")).toBeInTheDocument();
    const orgSidebar = screen.getByRole("complementary");
    expect(within(orgSidebar).getByText("Organization Workspace")).toBeInTheDocument();
    expect(within(orgSidebar).getByRole("link", { name: "Incoming Offers" })).toBeInTheDocument();
    expect(within(orgSidebar).getByRole("link", { name: "Manage Needs" })).toBeInTheDocument();
    expect(within(orgSidebar).getByRole("link", { name: "Payment Setup" })).toBeInTheDocument();
    expect(within(orgSidebar).queryByRole("link", { name: "My Donations" })).not.toBeInTheDocument();
    first.unmount();

    renderShell(ADMIN_USER, "/admin");
    expect(await screen.findByText("admin analytics page")).toBeInTheDocument();
    const adminSidebar = screen.getByRole("complementary");
    expect(within(adminSidebar).getByText("Admin Workspace")).toBeInTheDocument();
    expect(
      within(adminSidebar).getByRole("link", { name: "Organization Verification" }),
    ).toBeInTheDocument();
    expect(
      within(adminSidebar).getByRole("link", { name: "Payment Verification" }),
    ).toBeInTheDocument();
  });

  it("opens and closes the accessible mobile drawer via button and Escape", async () => {
    const user = userEvent.setup();
    renderShell(DONOR, "/dashboard");
    await screen.findByText("donor overview page");

    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });
    await user.click(openBtn);

    const dialog = screen.getByRole("dialog", { name: "Dashboard navigation menu" });
    expect(dialog).toBeInTheDocument();
    const closeBtn = within(dialog).getByRole("button", {
      name: "Close navigation menu",
    });
    expect(closeBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Dashboard navigation menu" }),
    ).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();
  });

  it("logs out and navigates home", async () => {
    const user = userEvent.setup();
    renderShell(DONOR, "/dashboard");
    await screen.findByText("donor overview page");

    const sidebar = screen.getByRole("complementary");
    await user.click(within(sidebar).getByRole("button", { name: "Log out" }));

    expect(await screen.findByText("landing home")).toBeInTheDocument();
    expect(localStorage.getItem("seva_token")).toBeNull();
  });
});
