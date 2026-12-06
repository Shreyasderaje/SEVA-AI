/** Login form tests: validation, password toggle, redirect, submit, and reduced motion. */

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

import { ApiError, apiFetch } from "@/lib/api";
import { AuthProvider } from "@/features/auth/auth-context";
import { LoginPage } from "@/features/auth/LoginPage";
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

function renderLogin(initialEntry: string | { pathname: string; state?: unknown } = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/account" element={<div>account destination</div>} />
          <Route path="/donations/new" element={<div>new donation destination</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  afterAll(() => {
    window.matchMedia = originalMatchMedia;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setMatchMedia(false);
  });

  it("shows validation messages for empty fields and does not call the API", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid email address", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "Whatever123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("toggles password visibility accessibly", async () => {
    const user = userEvent.setup();
    renderLogin();

    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    const toggleBtn = screen.getByRole("button", { name: "Show password" });

    expect(passwordInput.type).toBe("password");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(toggleBtn);
    expect(passwordInput.type).toBe("text");
    expect(
      screen.getByRole("button", { name: "Hide password" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("submits valid credentials to /api/auth/login and navigates to /account by default", async () => {
    const user = userEvent.setup();
    apiFetchMock.mockResolvedValueOnce(AUTH_RESPONSE);
    renderLogin();

    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText("Password"), "S3curePass!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/auth/login",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, options] = apiFetchMock.mock.calls[0];
    expect((options as { body: unknown }).body).toEqual({
      email: "donor@example.com",
      password: "S3curePass!",
    });
    expect(localStorage.getItem("seva_token")).toBe("test-access-token");
    expect(await screen.findByText("account destination")).toBeInTheDocument();
  });

  it("redirects back to location.state.from after successful login", async () => {
    const user = userEvent.setup();
    apiFetchMock.mockResolvedValueOnce(AUTH_RESPONSE);
    renderLogin({ pathname: "/login", state: { from: "/donations/new" } });

    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText("Password"), "S3curePass!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByText("new donation destination"),
    ).toBeInTheDocument();
  });

  it("surfaces backend error messages (e.g. wrong password) as an alert", async () => {
    const user = userEvent.setup();
    apiFetchMock.mockRejectedValueOnce(
      new ApiError(401, "Incorrect email or password"),
    );
    renderLogin();

    await user.type(screen.getByLabelText("Email"), "donor@example.com");
    await user.type(screen.getByLabelText("Password"), "WrongPass123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Incorrect email or password",
    );
  });

  it("renders cleanly with reduced motion and keeps fields immediately interactive", () => {
    setMatchMedia(true);
    renderLogin();

    expect(
      screen.getByText(/every shared item meets a/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();
  });
});
