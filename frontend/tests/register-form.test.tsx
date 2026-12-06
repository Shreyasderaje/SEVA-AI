/** Registration form tests: role toggle, org explanation, validation, visibility, submit. */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import { apiFetch } from "@/lib/api";
import { AuthProvider } from "@/features/auth/auth-context";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { AUTH_RESPONSE } from "./helpers";

const apiFetchMock = vi.mocked(apiFetch);
const originalMatchMedia = window.matchMedia;

function setMatchMedia(reducedMotion: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches:
        query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={["/register"]}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/account" element={<div>account hub</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("RegisterPage", () => {
  afterAll(() => {
    window.matchMedia = originalMatchMedia;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setMatchMedia(false);
  });

  it("renders both role choices with donor preselected", () => {
    renderRegister();

    const donorRadio = screen.getByRole("radio", { name: "Donor" }) as HTMLInputElement;
    const orgRadio = screen.getByRole("radio", { name: "Organization" }) as HTMLInputElement;
    expect(donorRadio.checked).toBe(true);
    expect(orgRadio.checked).toBe(false);
    expect(
      screen.queryByText(/verification document for administrator review/i),
    ).not.toBeInTheDocument();
  });

  it("switches to organization role and explains post-registration verification", async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.click(screen.getByRole("radio", { name: "Organization" }));
    const orgRadio = screen.getByRole("radio", { name: "Organization" }) as HTMLInputElement;
    expect(orgRadio.checked).toBe(true);
    expect(
      screen.getByText(/verification document for administrator review/i),
    ).toBeInTheDocument();
  });

  it("toggles visibility on password and confirm password inputs", async () => {
    const user = userEvent.setup();
    renderRegister();

    const pass = screen.getByLabelText(/^Password$/) as HTMLInputElement;
    const confirm = screen.getByLabelText("Confirm password") as HTMLInputElement;

    expect(pass.type).toBe("password");
    expect(confirm.type).toBe("password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    await user.click(screen.getByRole("button", { name: "Show confirm password" }));

    expect(pass.type).toBe("text");
    expect(confirm.type).toBe("text");
  });

  it("blocks submission when passwords do not match", async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText("Full name"), "Demo Donor");
    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText(/^Password$/), "S3curePass!");
    await user.type(screen.getByLabelText("Confirm password"), "Different1!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("blocks submission with a short password", async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.type(screen.getByLabelText("Full name"), "Demo Donor");
    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText(/^Password$/), "short");
    await user.type(screen.getByLabelText("Confirm password"), "short");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(
      await screen.findByText("Password must be at least 8 characters"),
    ).toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("submits a valid donor registration to /api/auth/register", async () => {
    const user = userEvent.setup();
    apiFetchMock.mockResolvedValueOnce(AUTH_RESPONSE);
    renderRegister();

    await user.type(screen.getByLabelText("Full name"), "Demo Donor");
    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText(/^Password$/), "S3curePass!");
    await user.type(screen.getByLabelText("Confirm password"), "S3curePass!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/auth/register",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, options] = apiFetchMock.mock.calls[0];
    expect((options as { body: unknown }).body).toEqual({
      email: "donor@example.com",
      password: "S3curePass!",
      full_name: "Demo Donor",
      role: "donor",
    });
    expect(localStorage.getItem("seva_token")).toBe("test-access-token");
    expect(await screen.findByText("account hub")).toBeInTheDocument();
  });

  it("submits a valid organization registration with role='organization'", async () => {
    const user = userEvent.setup();
    apiFetchMock.mockResolvedValueOnce({
      ...AUTH_RESPONSE,
      user: {
        ...AUTH_RESPONSE.user,
        role: "organization",
        full_name: "Hope Trust Rep",
        email: "org@example.com",
      },
    });
    renderRegister();

    await user.click(screen.getByRole("radio", { name: "Organization" }));
    await user.type(screen.getByLabelText("Full name"), "Hope Trust Rep");
    await user.type(screen.getByLabelText("Email"), "org@example.com");
    await user.type(screen.getByLabelText(/^Password$/), "S3curePass!");
    await user.type(screen.getByLabelText("Confirm password"), "S3curePass!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/auth/register",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, options] = apiFetchMock.mock.calls[0];
    expect((options as { body: unknown }).body).toEqual({
      email: "org@example.com",
      password: "S3curePass!",
      full_name: "Hope Trust Rep",
      role: "organization",
    });
    expect(await screen.findByText("account hub")).toBeInTheDocument();
  });

  it("renders cleanly when prefers-reduced-motion is enabled", () => {
    setMatchMedia(true);
    renderRegister();

    expect(screen.getByLabelText("Full name")).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Donor" })).toBeEnabled();
  });
});
