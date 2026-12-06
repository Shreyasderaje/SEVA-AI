import { ImageOff } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { getApiOrigin, getStoredToken, resolveApiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface ProtectedImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  placeholderClassName?: string;
  fallback?: ReactNode;
}

export function isProtectedApiImage(src: string): boolean {
  if (!src || src.startsWith("blob:") || src.startsWith("data:")) return false;
  if (src.startsWith("/api/")) return true;
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(src, window.location.origin);
      if (!parsed.pathname.startsWith("/api/")) return false;
      if (parsed.origin === window.location.origin) return true;
      const apiOrigin = getApiOrigin();
      return apiOrigin !== null && parsed.origin === apiOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

function revokeBlobUrl(objectUrl: string): void {
  if (typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(objectUrl);
  }
}

function closeWindowSafely(win: Window): void {
  try {
    if (typeof win.close === "function") {
      win.close();
    }
  } catch {
    // Ignore close errors on restricted window handles.
  }
}

/**
 * Fetches a protected `/api/...` file using the stored Bearer token and opens it
 * in a new tab via an ephemeral Blob URL without exposing the JWT in any URL or DOM.
 */
export async function openAuthorizedUrl(url: string): Promise<boolean> {
  if (!isProtectedApiImage(url)) {
    // Browsers intentionally return null when "noopener" is set, even on success.
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  }
  const token = getStoredToken();
  if (!token) return false;

  // Open synchronously during user activation without "noopener" so we retain
  // a handle to navigate the tab, then immediately sever the opener reference.
  const tab = window.open("", "_blank");
  if (!tab) return false;
  try {
    tab.opener = null;
  } catch {
    // Ignore non-writable opener mocks or browser restrictions.
  }

  try {
    const response = await fetch(resolveApiUrl(url), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      closeWindowSafely(tab);
      return false;
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      if (tab.location && typeof tab.location.replace === "function") {
        tab.location.replace(objectUrl);
      } else if (tab.location) {
        tab.location.href = objectUrl;
      }
    } catch {
      revokeBlobUrl(objectUrl);
      closeWindowSafely(tab);
      return false;
    }
    window.setTimeout(() => {
      revokeBlobUrl(objectUrl);
    }, 60_000);
    return true;
  } catch {
    closeWindowSafely(tab);
    return false;
  }
}

/**
 * Displays donation images served behind Bearer-authenticated endpoints (`/api/images/...`).
 * Fetches the binary response with `Authorization: Bearer <token>`, creates a temporary
 * Blob URL, revokes it on unmount or source change, and renders a graceful placeholder on failure.
 */
export function ProtectedImage({
  src,
  alt,
  className,
  placeholderClassName,
  fallback,
}: ProtectedImageProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");

  useEffect(() => {
    if (!src) {
      setBlobUrl(null);
      setStatus("error");
      return;
    }

    if (src.startsWith("blob:") || src.startsWith("data:") || !isProtectedApiImage(src)) {
      setBlobUrl(src);
      setStatus("loaded");
      return;
    }

    const token = getStoredToken();
    if (!token) {
      setBlobUrl(null);
      setStatus("error");
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    const controller = new AbortController();

    setBlobUrl(null);
    setStatus("loading");

    fetch(resolveApiUrl(src), {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Image request failed with status ${response.status}`);
        }
        return response.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          if (typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(objectUrl);
          }
          return;
        }
        createdObjectUrl = objectUrl;
        setBlobUrl(objectUrl);
        setStatus("loaded");
      })
      .catch(() => {
        if (cancelled) return;
        setBlobUrl(null);
        setStatus("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdObjectUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [src]);

  if (status === "loaded" && blobUrl) {
    return (
      <img
        src={blobUrl}
        alt={alt}
        className={className}
        onError={() => {
          setBlobUrl(null);
          setStatus("error");
        }}
      />
    );
  }

  if (status === "loading") {
    return (
      <div
        role={alt ? "img" : undefined}
        aria-label={alt ? `${alt} loading` : undefined}
        aria-hidden={alt ? undefined : true}
        className={cn(
          "animate-pulse bg-[#0B4035]/10",
          placeholderClassName ?? className,
        )}
      />
    );
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  return (
    <div
      role={alt ? "img" : undefined}
      aria-label={alt ? `${alt} unavailable` : undefined}
      aria-hidden={alt ? undefined : true}
      className={cn(
        "flex flex-col items-center justify-center gap-1.5 bg-[#F5F0E5] text-[#0B4035]/55",
        placeholderClassName ?? className,
      )}
    >
      <ImageOff className="h-5 w-5" aria-hidden="true" />
      <span className="text-[11px] font-medium">Photo unavailable</span>
    </div>
  );
}
