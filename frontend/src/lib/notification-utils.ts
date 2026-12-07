/** Utilities for safe notification routing and UTC-to-local timestamp formatting. */

import type { UserRole } from "@/types/auth";

const HAS_TIMEZONE_SUFFIX = /(Z|[+-]\d{2}:\d{2}|GMT|UTC)$/i;
const NAIVE_ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Parse a backend timestamp safely into a Date.
 * Timestamps already marked UTC (ending in Z) or carrying an explicit offset
 * are parsed directly without extra conversion. Legacy naive ISO strings
 * without timezone info are treated as UTC.
 */
export function parseUtcTimestamp(value: string | null | undefined): Date | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (!HAS_TIMEZONE_SUFFIX.test(trimmed) && NAIVE_ISO_DATE_TIME.test(trimmed)) {
    normalized = `${trimmed.replace(" ", "T")}Z`;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Format a backend UTC timestamp into a concise, human-readable relative label
 * in the user's local timezone (e.g. "Just now", "5 minutes ago", "Yesterday").
 */
export function formatNotificationRelativeTime(
  value: string | null | undefined,
  now: Date = new Date(),
): string {
  const date = parseUtcTimestamp(value);
  if (!date) return "Time unavailable";

  const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSeconds < 60) {
    return "Just now";
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} ${diffMinutes === 1 ? "minute" : "minutes"} ago`;
  }

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );

  if (date >= todayStart) {
    const diffHours = Math.floor(diffMinutes / 60);
    return `${diffHours} ${diffHours === 1 ? "hour" : "hours"} ago`;
  }

  if (date >= yesterdayStart) {
    return "Yesterday";
  }

  const diffDays = Math.floor((todayStart.getTime() - date.getTime()) / 86_400_000) + 1;
  if (diffDays < 7) {
    return `${diffDays} days ago`;
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

/**
 * Format full localized date & time for tooltips, hover titles, and screen readers.
 */
export function formatNotificationFullDateTime(
  value: string | null | undefined,
): string {
  const date = parseUtcTimestamp(value);
  if (!date) return "Unknown time";
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export interface SafeNotificationLinkResult {
  /** Validated internal router path (including query string) or null when blocked. */
  path: string | null;
  reason?: "empty" | "invalid" | "forbidden";
  fallbackPath: string;
}

export function getDefaultDashboardPath(role: UserRole | undefined): string {
  if (role === "organization") return "/organization";
  if (role === "admin") return "/admin";
  if (role === "donor") return "/dashboard";
  return "/notifications";
}

function isKnownRouteForRole(
  pathname: string,
  role: UserRole | undefined,
): "allowed" | "forbidden" | "invalid" {
  // Public & all-authenticated-role routes
  if (
    pathname === "/organizations" ||
    pathname === "/notifications" ||
    pathname === "/account"
  ) {
    return "allowed";
  }

  // Donor routes
  if (
    pathname === "/dashboard" ||
    pathname === "/donations" ||
    pathname === "/donations/new" ||
    /^\/donations\/[^/]+$/.test(pathname)
  ) {
    return role === "donor" ? "allowed" : "forbidden";
  }

  // Organization routes
  if (
    pathname === "/organization" ||
    pathname === "/organization/apply" ||
    pathname === "/organization/offers" ||
    pathname === "/organization/payments" ||
    pathname === "/organization/needs/new" ||
    /^\/organization\/needs\/[^/]+\/edit$/.test(pathname)
  ) {
    return role === "organization" ? "allowed" : "forbidden";
  }

  // Admin routes
  if (
    pathname === "/admin" ||
    pathname === "/admin/organizations" ||
    /^\/admin\/organizations\/[^/]+$/.test(pathname) ||
    pathname === "/admin/payments"
  ) {
    return role === "admin" ? "allowed" : "forbidden";
  }

  return "invalid";
}

/**
 * Validate and role-check an internal notification link before passing it to React Router.
 * Rejects external URLs, protocol-relative URLs (//...), javascript:/data: links,
 * malformed paths, and routes restricted from the active user role.
 */
export function resolveSafeNotificationLink(
  rawLink: string | null | undefined,
  role: UserRole | undefined,
): SafeNotificationLinkResult {
  const fallbackPath = getDefaultDashboardPath(role);
  if (!rawLink || typeof rawLink !== "string") {
    return { path: null, reason: "empty", fallbackPath };
  }

  const trimmed = rawLink.trim();
  if (!trimmed) {
    return { path: null, reason: "empty", fallbackPath };
  }

  // Reject control characters, backslashes, protocol-relative (//), or non-relative schemes.
  if (
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    trimmed.includes("\\") ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//")
  ) {
    return { path: null, reason: "invalid", fallbackPath };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://seva.invalid");
  } catch {
    return { path: null, reason: "invalid", fallbackPath };
  }

  if (
    parsed.origin !== "https://seva.invalid" ||
    !parsed.pathname.startsWith("/") ||
    parsed.pathname.startsWith("//")
  ) {
    return { path: null, reason: "invalid", fallbackPath };
  }

  const check = isKnownRouteForRole(parsed.pathname, role);
  if (check === "forbidden") {
    return { path: null, reason: "forbidden", fallbackPath };
  }
  if (check === "invalid") {
    return { path: null, reason: "invalid", fallbackPath };
  }

  return {
    path: `${parsed.pathname}${parsed.search}${parsed.hash}`,
    fallbackPath,
  };
}
