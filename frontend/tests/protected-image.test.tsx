/** ProtectedImage tests: Bearer auth fetch, Blob URL creation/revocation, stale unmount guard, fallback. */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isProtectedApiImage,
  openAuthorizedUrl,
  ProtectedImage,
} from "@/components/dashboard/ProtectedImage";
import { TOKEN_STORAGE_KEY } from "@/lib/api";

describe("ProtectedImage", () => {
  const originalFetch = globalThis.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    localStorage.clear();
    URL.createObjectURL = vi.fn(() => "blob:http://localhost/img-1");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("fetches protected image with Bearer token and renders Blob URL without exposing token", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "secret-jwt-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["jpeg-bytes"], { type: "image/jpeg" }), {
        status: 200,
      }),
    );
    globalThis.fetch = fetchMock;

    const { container, unmount } = render(
      <ProtectedImage
        src="/api/images/abc-123"
        alt="Donation photo 1"
        className="aspect-square w-full object-cover"
      />,
    );

    const img = await screen.findByRole("img", { name: "Donation photo 1" });
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", "blob:http://localhost/img-1");
    expect(img).toHaveClass("aspect-square", "w-full", "object-cover");
    expect(container.innerHTML).not.toContain("secret-jwt-token");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/images/abc-123");
    expect(init.headers).toEqual({ Authorization: "Bearer secret-jwt-token" });

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/img-1");
  });

  it("revokes old Blob URL when src changes", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "token-1");
    let seq = 0;
    URL.createObjectURL = vi.fn(() => `blob:http://localhost/img-${++seq}`);
    globalThis.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(new Blob(["bytes"], { type: "image/jpeg" }), { status: 200 }),
      ),
    );

    const { rerender } = render(
      <ProtectedImage src="/api/images/1" alt="Donation photo 1" />,
    );

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Donation photo 1" })).toHaveAttribute(
        "src",
        "blob:http://localhost/img-1",
      );
    });

    rerender(<ProtectedImage src="/api/images/2" alt="Donation photo 1" />);

    await waitFor(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/img-1");
      expect(screen.getByRole("img", { name: "Donation photo 1" })).toHaveAttribute(
        "src",
        "blob:http://localhost/img-2",
      );
    });
  });

  it("shows graceful placeholder on 401 or missing token without broken img", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    // Missing token -> does not fire unauthenticated fetch
    const first = render(
      <ProtectedImage src="/api/images/1" alt="Donation photo 1" />,
    );
    expect(screen.getByText("Photo unavailable")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Donation photo 1 unavailable" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    first.unmount();

    // Unauthorized response -> shows custom fallback if provided
    localStorage.setItem(TOKEN_STORAGE_KEY, "expired-token");
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));

    render(
      <ProtectedImage
        src="/api/images/2"
        alt=""
        fallback={<span>Custom fallback icon</span>}
      />,
    );

    expect(await screen.findByText("Custom fallback icon")).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("guards against stale async resolution after unmount and revokes orphaned Blob URL", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "token-1");
    let resolveResponse!: (value: Response) => void;
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve;
        }),
    );

    const { unmount } = render(
      <ProtectedImage src="/api/images/slow" alt="Donation photo 1" />,
    );

    unmount();
    resolveResponse(
      new Response(new Blob(["late"], { type: "image/jpeg" }), { status: 200 }),
    );

    await waitFor(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/img-1");
    });
  });

  it("openAuthorizedUrl synchronously opens tab, severs opener, fetches with Bearer token, navigates to Blob URL, and schedules cleanup", async () => {
    vi.useFakeTimers();
    localStorage.setItem(TOKEN_STORAGE_KEY, "doc-jwt-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["pdf"], { type: "application/pdf" }), { status: 200 }),
    );
    globalThis.fetch = fetchMock;

    const replaceSpy = vi.fn();
    const closeSpy = vi.fn();
    const mockTab = {
      opener: window,
      location: { replace: replaceSpy, href: "about:blank" },
      close: closeSpy,
    } as unknown as Window;
    const openSpy = vi.spyOn(window, "open").mockReturnValue(mockTab);

    const ok = await openAuthorizedUrl("/api/organizations/org-1/verification-document");

    expect(ok).toBe(true);
    expect(openSpy).toHaveBeenCalledWith("", "_blank");
    expect(mockTab.opener).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/org-1/verification-document", {
      headers: { Authorization: "Bearer doc-jwt-token" },
    });
    expect(replaceSpy).toHaveBeenCalledWith("blob:http://localhost/img-1");
    expect(closeSpy).not.toHaveBeenCalled();

    // Blob URL should remain alive right after opening, then revoke cleanly on timer.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/img-1");
  });

  it("openAuthorizedUrl respects actual browser noopener null-return semantics on external URLs without false errors", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    // Browsers intentionally return null when "noopener,noreferrer" succeeds.
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);

    const ok = await openAuthorizedUrl("https://example.org/docs/guide.pdf");

    expect(ok).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.org/docs/guide.pdf",
      "_blank",
      "noopener,noreferrer",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl detects genuine popup blocking and skips fetch", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "doc-jwt-token");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);

    const ok = await openAuthorizedUrl("/api/organizations/org-1/verification-document");

    expect(ok).toBe(false);
    expect(openSpy).toHaveBeenCalledWith("", "_blank");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl aborts cleanly before opening tab when token is missing", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    const openSpy = vi.spyOn(window, "open");

    const ok = await openAuthorizedUrl("/api/organizations/org-1/verification-document");

    expect(ok).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl closes empty tab and returns false on 401 unauthorized response", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "expired-token");
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    const closeSpy = vi.fn();
    const mockTab = {
      opener: window,
      location: { replace: vi.fn(), href: "about:blank" },
      close: closeSpy,
    } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(mockTab);

    const ok = await openAuthorizedUrl("/api/payments/pay-1/receipt");

    expect(ok).toBe(false);
    expect(mockTab.opener).toBeNull();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl closes empty tab and returns false when document fetch fails", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "doc-jwt-token");
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network failure"));
    const closeSpy = vi.fn();
    const mockTab = {
      opener: window,
      location: { replace: vi.fn(), href: "about:blank" },
      close: closeSpy,
    } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(mockTab);

    const ok = await openAuthorizedUrl("/api/organizations/org-1/verification-document");

    expect(ok).toBe(false);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl revokes Blob URL immediately and closes tab if navigation fails", async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, "doc-jwt-token");
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(new Blob(["pdf"], { type: "application/pdf" }), { status: 200 }),
    );
    const closeSpy = vi.fn();
    const mockTab = {
      opener: window,
      location: {
        replace: vi.fn(() => {
          throw new Error("Navigation blocked");
        }),
        href: "about:blank",
      },
      close: closeSpy,
    } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(mockTab);

    const ok = await openAuthorizedUrl("/api/organizations/org-1/verification-document");

    expect(ok).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:http://localhost/img-1");
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("isProtectedApiImage classifies relative, configured Render origin, and unrelated external URLs accurately", () => {
    vi.stubEnv("VITE_API_BASE_URL", "");
    expect(isProtectedApiImage("/api/images/abc")).toBe(true);
    expect(isProtectedApiImage("https://seva-api.onrender.com/api/images/abc")).toBe(false);
    expect(isProtectedApiImage("https://cdn.example.com/photo.jpg")).toBe(false);
    expect(isProtectedApiImage("blob:http://localhost/1")).toBe(false);
    expect(isProtectedApiImage("data:image/png;base64,AA")).toBe(false);

    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com/");
    expect(isProtectedApiImage("/api/images/abc")).toBe(true);
    expect(isProtectedApiImage("https://seva-api.onrender.com/api/images/abc")).toBe(true);
    expect(
      isProtectedApiImage(
        "https://seva-api.onrender.com/api/organizations/1/verification-document?dl=1",
      ),
    ).toBe(true);
    // Unrelated external origin with `/api/` path must never receive our Bearer token.
    expect(isProtectedApiImage("https://untrusted.example.com/api/images/abc")).toBe(false);
  });

  it("fetches relative and cross-origin protected images with Authorization when VITE_API_BASE_URL is configured", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com/");
    localStorage.setItem(TOKEN_STORAGE_KEY, "cross-origin-jwt");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["jpeg"], { type: "image/jpeg" }), { status: 200 }),
    );
    globalThis.fetch = fetchMock;

    render(<ProtectedImage src="/api/images/photo-99" alt="Cross origin photo" />);
    const img = await screen.findByRole("img", { name: "Cross origin photo" });
    expect(img).toHaveAttribute("src", "blob:http://localhost/img-1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://seva-api.onrender.com/api/images/photo-99",
      expect.objectContaining({
        headers: { Authorization: "Bearer cross-origin-jwt" },
      }),
    );

    // Unrelated external image renders directly without triggering authorized fetch.
    fetchMock.mockClear();
    render(<ProtectedImage src="https://cdn.example.com/public.png" alt="External public" />);
    const pubImg = await screen.findByRole("img", { name: "External public" });
    expect(pubImg).toHaveAttribute("src", "https://cdn.example.com/public.png");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("openAuthorizedUrl fetches cross-origin Render document endpoints with Bearer token", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com/");
    localStorage.setItem(TOKEN_STORAGE_KEY, "cross-origin-doc-jwt");
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(new Blob(["%PDF"], { type: "application/pdf" }), { status: 200 }),
      ),
    );
    globalThis.fetch = fetchMock;

    const replaceSpy = vi.fn();
    const mockTab = {
      opener: window,
      location: { replace: replaceSpy, href: "about:blank" },
      close: vi.fn(),
    } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(mockTab);

    const okRel = await openAuthorizedUrl("/api/organizations/org-2/verification-document");
    expect(okRel).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://seva-api.onrender.com/api/organizations/org-2/verification-document",
      { headers: { Authorization: "Bearer cross-origin-doc-jwt" } },
    );

    fetchMock.mockClear();
    const okAbs = await openAuthorizedUrl("https://seva-api.onrender.com/api/payments/p1/receipt");
    expect(okAbs).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://seva-api.onrender.com/api/payments/p1/receipt",
      { headers: { Authorization: "Bearer cross-origin-doc-jwt" } },
    );
  });
});
