/** Lightweight event bus so successful workflow mutations trigger debounced notification refreshes. */

type MutationListener = (path: string) => void;

const listeners = new Set<MutationListener>();

export function subscribeMutationRefresh(listener: MutationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitMutationRefresh(path: string): void {
  listeners.forEach((listener) => {
    try {
      listener(path);
    } catch {
      // Never allow listener errors to disrupt API callers.
    }
  });
}

export function shouldEmitMutationRefresh(method: string, path: string): boolean {
  if (method.toUpperCase() === "GET") return false;
  if (path.startsWith("/api/auth/")) return false;
  if (path.startsWith("/api/notifications")) return false;
  return true;
}
