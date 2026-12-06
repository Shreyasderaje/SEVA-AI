/** Landing page tests: Giving Network sections, 5-stage preview, CTAs, and reduced motion. */

import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import { AuthProvider } from "@/features/auth/auth-context";
import { LandingPage } from "@/features/home/LandingPage";
import { apiFetch } from "@/lib/api";
import { DONOR } from "./helpers";

const apiFetchMock = vi.mocked(apiFetch);

const originalIntersectionObserver = globalThis.IntersectionObserver;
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

function renderLandingPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("LandingPage", () => {
  beforeAll(() => {
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null = null;
      readonly rootMargin: string = "";
      readonly thresholds: ReadonlyArray<number> = [];
      private callback: IntersectionObserverCallback;

      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
      }

      observe(target: Element) {
        this.callback(
          [{ isIntersecting: true, target } as IntersectionObserverEntry],
          this,
        );
      }

      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    globalThis.IntersectionObserver =
      MockIntersectionObserver as unknown as typeof IntersectionObserver;
  });

  afterAll(() => {
    globalThis.IntersectionObserver = originalIntersectionObserver;
    window.matchMedia = originalMatchMedia;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setMatchMedia(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders all Giving Network sections, CTAs, and lazy-loaded categories", async () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /give what you can\. reach those who need it\./i,
      }),
    ).toBeInTheDocument();

    const donateLinks = screen.getAllByRole("link", { name: /donate items/i });
    expect(donateLinks.length).toBe(2);
    for (const link of donateLinks) {
      expect(link).toHaveAttribute("href", "/register");
    }

    const orgLinks = screen.getAllByRole("link", {
      name: /find organizations/i,
    });
    expect(orgLinks.length).toBe(2);
    for (const link of orgLinks) {
      expect(link).toHaveAttribute("href", "/organizations");
    }

    expect(screen.getByText("The Giving Connection")).toBeInTheDocument();
    expect(
      screen.getByText(/illustrative matching preview/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Winter jackets")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /every useful item can become someone's next opportunity\./i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 2, name: /how it works/i }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/01 — list your donation/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/02 — get category suggestions/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/03 — organizations receive offers/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/04 — pickup and completion/i).length,
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /accepted donation categories/i,
      }),
    ).toBeInTheDocument();
    for (const label of [
      "Clothing",
      "Grains & Rice",
      "Packaged Food",
      "Utensils",
      "Other essentials",
    ]) {
      expect((await screen.findAllByText(label)).length).toBeGreaterThanOrEqual(
        1,
      );
    }

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /giving brings us closer\./i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /dot-matrix illustration/i }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 2, name: /trust and privacy/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Optional pickup coordinates")).toBeInTheDocument();
    expect(screen.getByText("Metadata stripped on upload")).toBeInTheDocument();
    expect(screen.getByText("Direct UPI app payments")).toBeInTheDocument();
    expect(screen.getByText("Admin-verified organizations")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /have something to give\?/i,
      }),
    ).toBeInTheDocument();
  });

  it("advances the 5-stage illustrative hero matching sequence once and settles", () => {
    vi.useFakeTimers();
    renderLandingPage();

    expect(screen.getByText("Stage 1 / 5 · Item listed")).toBeInTheDocument();
    expect(screen.getByText(/scanning primary photo/i)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(screen.getByText("Stage 2 / 5 · Category scan")).toBeInTheDocument();
    expect(
      screen.getByText(/ai suggestion: clothing \(from photo\)/i),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByText("Stage 3 / 5 · Reaching NGOs")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(screen.getByText("Stage 4 / 5 · Match ranked")).toBeInTheDocument();
    expect(screen.getByText("94% fit")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(screen.getByText("Stage 5 / 5 · Pickup ready")).toBeInTheDocument();
    expect(
      screen.getByText("Pickup confirmed & scheduled"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /replay sequence/i }),
    ).toBeInTheDocument();

    // Remains settled at Stage 5 without auto-looping.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("Stage 5 / 5 · Pickup ready")).toBeInTheDocument();
  });

  it("routes Donate items CTAs to /donations/new when signed in as a donor", async () => {
    localStorage.setItem("seva_token", "donor-token");
    apiFetchMock.mockResolvedValueOnce(DONOR);

    renderLandingPage();

    await waitFor(() => {
      const donateLinks = screen.getAllByRole("link", {
        name: /donate items/i,
      });
      for (const link of donateLinks) {
        expect(link).toHaveAttribute("href", "/donations/new");
      }
    });
  });

  it("renders the final static Stage 5 state immediately when prefers-reduced-motion is enabled", () => {
    setMatchMedia(true);
    renderLandingPage();

    expect(screen.getByText("Stage 5 / 5 · Pickup ready")).toBeInTheDocument();
    expect(screen.getByText("94% fit")).toBeInTheDocument();
    expect(
      screen.getByText("Pickup confirmed & scheduled"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /replay sequence/i }),
    ).not.toBeInTheDocument();
  });
});
