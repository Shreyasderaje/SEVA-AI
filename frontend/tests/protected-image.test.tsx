/** ProtectedImage tests: Bearer auth fetch, Blob URL creation/revocation, stale unmount guard, fallback. */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openAuthorizedUrl, ProtectedImage } from "@/components/dashboard/ProtectedImage";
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
});
