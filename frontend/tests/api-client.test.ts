/** API client tests — exercise the REAL `@/lib/api` module.
 *
 * Every other test file mocks `@/lib/api`, which is why a multipart-body
 * regression could ship unnoticed: the real encoder was never executed.
 * These tests therefore drive the real `apiFetch` against a stubbed
 * `globalThis.fetch` and assert on the outgoing request.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, getApiBaseUrl, resolveApiUrl, setStoredToken } from "@/lib/api";

const fetchMock = vi.fn();

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

function textResponse(text: string, status = 500): Response {
  return {
    ok: false,
    status,
    json: async () => {
      throw new Error("not json");
    },
    text: async () => text,
  } as unknown as Response;
}

/** The `init` argument of the n-th fetch call. */
function initOf(index = 0): RequestInit {
  return fetchMock.mock.calls[index][1] as RequestInit;
}

/** The `init.headers` of the n-th fetch call, lower-cased. */
function headersOf(index = 0): Record<string, string> {
  const headers = (initOf(index).headers ?? {}) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  setStoredToken(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("apiFetch — multipart requests", () => {
  it("sends a FormData body untouched when json is false", async () => {
    const form = new FormData();
    form.append("title", "Winter jackets");
    form.append("images", new File(["bytes"], "a.jpg", { type: "image/jpeg" }));

    await apiFetch("/api/donations", { method: "POST", body: form, json: false });

    // The body must be the FormData instance itself. JSON-encoding it would
    // yield "{}" and silently drop every field.
    expect(initOf().body).toBe(form);
    expect(initOf().body).toBeInstanceOf(FormData);
    expect(JSON.stringify(initOf().body)).toBe("{}");
  });

  it("never sets a Content-Type for FormData (the browser owns the boundary)", async () => {
    const form = new FormData();
    form.append("document", new File(["%PDF-1.4"], "reg.pdf"));

    await apiFetch("/api/organizations/apply", {
      method: "POST",
      body: form,
      json: false,
    });

    // A manual multipart/form-data header without a boundary breaks parsing.
    expect(headersOf()["content-type"]).toBeUndefined();
  });

  it("still sends FormData as multipart when the json flag is forgotten", async () => {
    // Defensive: a caller that omits `json: false` must not fall back to the
    // JSON encoder, because that is exactly how uploads silently break.
    const form = new FormData();
    form.append("upi_id", "hopetrust@okbank");

    await apiFetch("/api/payments/setup", { method: "POST", body: form });

    expect(initOf().body).toBe(form);
    expect(headersOf()["content-type"]).toBeUndefined();
  });

  it("sends a plain BodyInit as-is when json is false", async () => {
    await apiFetch("/api/raw", {
      method: "POST",
      body: "raw-payload",
      json: false,
    });

    expect(initOf().body).toBe("raw-payload");
    expect(headersOf()["content-type"]).toBeUndefined();
  });
});

describe("apiFetch — authentication", () => {
  it("attaches the stored bearer token", async () => {
    setStoredToken("token-abc");

    await apiFetch("/api/auth/me");

    expect(headersOf()["authorization"]).toBe("Bearer token-abc");
  });

  it("omits the authorization header when auth is false", async () => {
    setStoredToken("token-abc");

    await apiFetch("/api/categories", { auth: false });

    expect(headersOf()["authorization"]).toBeUndefined();
  });

  it("omits the authorization header when no token is stored", async () => {
    await apiFetch("/api/categories");

    expect(headersOf()["authorization"]).toBeUndefined();
  });
});

describe("apiFetch — responses and errors", () => {
  it("returns the parsed JSON payload on success", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "donation-1" }));

    await expect(apiFetch<{ id: string }>("/api/donations/d1")).resolves.toEqual({
      id: "donation-1",
    });
  });

  it("returns undefined for a 204 No Content response", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => ({}),
    } as Response);

    await expect(apiFetch("/api/donations/d1/cancel")).resolves.toBeUndefined();
  });

  it("surfaces a string detail from the error body", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ detail: "Provide between 1 and 3 photographs" }, 422),
    );

    await expect(
      apiFetch("/api/donations", { method: "POST", body: {} }),
    ).rejects.toMatchObject({
      status: 422,
      message: "Provide between 1 and 3 photographs",
    });
  });

  it("surfaces the first FastAPI validation message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { detail: [{ loc: ["body", "title"], msg: "Field required", type: "missing" }] },
        422,
      ),
    );

    await expect(
      apiFetch("/api/donations", { method: "POST", body: {} }),
    ).rejects.toMatchObject({
      status: 422,
      message: "Field required",
    });
  });

  it("falls back to a generic message for a non-JSON error body", async () => {
    fetchMock.mockResolvedValue(textResponse("<html>Bad Gateway</html>", 502));

    await expect(apiFetch("/api/categories")).rejects.toMatchObject({
      status: 502,
      message: "Request failed with status 502",
    });
  });

  it("reports an unreachable server with status 0", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(apiFetch("/api/categories")).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch("/api/categories")).rejects.toMatchObject({
      status: 0,
      message: "Cannot reach the server. Check your connection and try again.",
    });
  });
});

describe("API base URL resolution", () => {
  it("retains relative API paths when VITE_API_BASE_URL is unset", () => {
    vi.stubEnv("VITE_API_BASE_URL", "");
    expect(getApiBaseUrl()).toBe("");
    expect(resolveApiUrl("/api/auth/login?next=%2Fdashboard")).toBe(
      "/api/auth/login?next=%2Fdashboard",
    );
  });

  it("strips trailing slashes from VITE_API_BASE_URL and preserves paths/queries", () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com///");
    expect(getApiBaseUrl()).toBe("https://seva-api.onrender.com");
    expect(resolveApiUrl("/api/donations?page=2&status=pending")).toBe(
      "https://seva-api.onrender.com/api/donations?page=2&status=pending",
    );
  });

  it("preserves absolute HTTP/HTTPS, blob:, and data: URLs untouched", () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com");
    expect(resolveApiUrl("https://other.example.com/file.png")).toBe(
      "https://other.example.com/file.png",
    );
    expect(resolveApiUrl("http://localhost:8000/api/health")).toBe(
      "http://localhost:8000/api/health",
    );
    expect(resolveApiUrl("blob:http://localhost/abc")).toBe("blob:http://localhost/abc");
    expect(resolveApiUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
  });

  it("sends multipart FormData and Bearer JSON requests to resolved Render URL", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://seva-api.onrender.com/");
    setStoredToken("prod-jwt");

    const form = new FormData();
    form.append("title", "Rice bags");
    await apiFetch("/api/donations", { method: "POST", body: form, json: false });

    expect(fetchMock.mock.calls[0][0]).toBe("https://seva-api.onrender.com/api/donations");
    expect(initOf(0).body).toBe(form);
    expect(headersOf(0)["content-type"]).toBeUndefined();
    expect(headersOf(0)["authorization"]).toBe("Bearer prod-jwt");
  });
});
