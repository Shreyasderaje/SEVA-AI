/** Minimal typed API client. Tokens live in localStorage; in development,
 * relative `/api` requests go through the Vite dev proxy, while in production
 * `VITE_API_BASE_URL` targets the Render FastAPI origin directly. Errors are
 * normalised into `ApiError` with a safe, user-presentable message. */

export const TOKEN_STORAGE_KEY = "seva_token";

export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
  return raw.trim().replace(/\/+$/, "");
}

export function getApiOrigin(): string | null {
  const base = getApiBaseUrl();
  if (!base) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (/^(https?:|blob:|data:)/i.test(path)) {
    return path;
  }
  const base = getApiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function detailToMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.length > 0) return detail;
  if (Array.isArray(detail)) {
    // FastAPI validation errors: [{loc, msg, type}, ...]
    const first = detail[0] as { msg?: string } | undefined;
    if (first && typeof first.msg === "string") return first.msg;
  }
  return fallback;
}

/**
 * Request options. Omit `json` (or set it to `true`) to JSON-encode the
 * body. Set `json: false` to send the body as-is — multipart/form-data for
 * uploads. The union makes `json: false` require a `BodyInit`, so a
 * FormData payload cannot be sent with the JSON encoder by accident.
 */
export type ApiFetchOptions =
  | {
      method?: string;
      body?: unknown;
      /** Attach the stored bearer token (default true). */
      auth?: boolean;
      json?: true;
    }
  | {
      method?: string;
      body: BodyInit;
      /** Attach the stored bearer token (default true). */
      auth?: boolean;
      json: false;
    };

import {
  emitMutationRefresh,
  shouldEmitMutationRefresh,
} from "@/lib/notification-events";

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { method = "GET", body, auth = true, json = true } = options;

  // A FormData body is ALWAYS sent as multipart/form-data, even when the
  // caller forgot `json: false`. JSON-encoding it would silently produce
  // "{}" and drop every field — the browser must also set the multipart
  // boundary, so we never attach a Content-Type header for it.
  const multipart = isFormData(body);
  const asJson = json && !multipart;

  const headers: Record<string, string> = {};
  if (body !== undefined && asJson) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getStoredToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(resolveApiUrl(path), {
      method,
      headers,
      body:
        body !== undefined
          ? asJson
            ? JSON.stringify(body)
            : (body as BodyInit)
          : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      message = detailToMessage(data?.detail, message);
    } catch {
      // Non-JSON error body — keep the generic message.
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    if (shouldEmitMutationRefresh(method, path)) {
      emitMutationRefresh(path);
    }
    return undefined as T;
  }
  const result = (await response.json()) as T;
  if (shouldEmitMutationRefresh(method, path)) {
    emitMutationRefresh(path);
  }
  return result;
}
