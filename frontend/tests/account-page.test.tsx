/** Account hub tests: role-specific workspace links, account details, and sign out. */

import { render, screen } from "@testing-library/react";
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

import { AccountPage } from "@/features/auth/AccountPage";
import { AuthProvider } from "@/features/auth/auth-context";
import { apiFetch } from "@/lib/api";
import type { User } from "@/types/auth";
import { DONOR } from "./helpers";

const apiFetchMock = vi.mocked(apiFetch);

function renderAccount(user: User) {
  localStorage.setItem("seva_token", "test-token");
  apiFetchMock.mockResolvedValueOnce(user);
  return render(
    <MemoryRouter initialEntries={["/account"]}>
      <AuthProvider>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/" element={<div>home landing</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows donor workspace links and account details", async () => {
    renderAccount(DONOR);

    expect(await screen.findByText(`Hello, ${DONOR.full_name}`)).toBeInTheDocument();
    expect(screen.getByText(DONOR.email)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /open donor dashboard/i }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      screen.getByRole("link", { name: /create donation/i }),
    ).toHaveAttribute("href", "/donations/new");
    expect(
      screen.getByRole("link", { name: /my donations/i }),
    ).toHaveAttribute("href", "/donations");
    expect(
      screen.getByRole("link", { name: /view notifications/i }),
    ).toHaveAttribute("href", "/notifications");
  });

  it("shows organization workspace links and verification reminder", async () => {
    renderAccount({
      ...DONOR,
      id: "user-org-1",
      role: "organization",
      full_name: "Hope Trust",
      email: "hope@example.org",
    });

    expect(await screen.findByText("Hello, Hope Trust")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /open organization workspace/i }),
    ).toHaveAttribute("href", "/organization");
    expect(
      screen.getByRole("link", { name: /verification application/i }),
    ).toHaveAttribute("href", "/organization/apply");
    expect(
      screen.getByRole("link", { name: /incoming offers/i }),
    ).toHaveAttribute("href", "/organization/offers");
    expect(
      screen.getByRole("link", { name: /payment setup \(upi\)/i }),
    ).toHaveAttribute("href", "/organization/payments");
    expect(
      screen.getByText(/require admin verification first/i),
    ).toBeInTheDocument();
  });

  it("shows admin workspace links", async () => {
    renderAccount({
      ...DONOR,
      id: "user-admin-1",
      role: "admin",
      full_name: "Admin User",
      email: "admin@seva.example",
    });

    expect(await screen.findByText("Hello, Admin User")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /open analytics overview/i }),
    ).toHaveAttribute("href", "/admin");
    expect(
      screen.getByRole("link", { name: /organization queue/i }),
    ).toHaveAttribute("href", "/admin/organizations");
    expect(
      screen.getByRole("link", { name: /payment verification/i }),
    ).toHaveAttribute("href", "/admin/payments");
  });

  it("logs out and returns to home", async () => {
    const user = userEvent.setup();
    renderAccount(DONOR);

    await screen.findByText(`Hello, ${DONOR.full_name}`);
    await user.click(screen.getByRole("button", { name: /log out/i }));

    expect(localStorage.getItem("seva_token")).toBeNull();
    expect(await screen.findByText("home landing")).toBeInTheDocument();
  });
});
