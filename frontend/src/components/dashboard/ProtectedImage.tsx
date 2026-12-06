import { ImageOff } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { getStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface ProtectedImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  placeholderClassName?: string;
  fallback?: ReactNode;
}

function isProtectedApiImage(src: string): boolean {
  if (src.startsWith("/api/")) return true;
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(src, window.location.origin);
      return (
        parsed.origin === window.location.origin &&
        parsed.pathname.startsWith("/api/")
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Fetches a protected `/api/...` file using the stored Bearer token and opens it
 * in a new tab via an ephemeral Blob URL without exposing the JWT in any URL or DOM.
 */
export async function openAuthorizedUrl(url: string): Promise<boolean> {
  if (!isProtectedApiImage(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  }
  const token = getStoredToken();
  if (!token) return false;
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return false;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const opened = window.open(objectUrl, "_blank", "noopener,noreferrer");
    if (!opened) {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
      return false;
    }
    window.setTimeout(() => {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
    }, 60_000);
    return true;
  } catch {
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

    fetch(src, {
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
