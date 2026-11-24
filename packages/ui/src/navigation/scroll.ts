// Scroll restoration — remembers the offset per soft-visited URL.

import type { RouterEvents } from "./navigation";

export interface ScrollRestorationOptions {
  /** URL → offset storage (default `sessionStorage`). */
  readonly storage?: Pick<Storage, "getItem" | "setItem">;
  /** Storage key (default `kwiva:scroll`). */
  readonly key?: string;
  /** Scroll container (default `window`). */
  readonly target?: Pick<Window, "scrollTo" | "scrollY">;
}

type Offsets = Record<string, number>;

function readOffsets(storage: Pick<Storage, "getItem">, key: string): Offsets {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return {};
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return {};
    const offsets: Offsets = {};
    // Keep the store bounded; a long session must not grow sessionStorage.
    const entries = Object.entries(value).slice(-50);
    for (const [url, offset] of entries) {
      if (typeof offset === "number") offsets[url] = offset;
    }
    return offsets;
  } catch {
    return {};
  }
}

/**
 * Persist scroll offsets on visit start and restore them on finish (unknown
 * URLs start at the top). Returns a disposer.
 */
export function installScrollRestoration(
  events: RouterEvents,
  options: ScrollRestorationOptions = {}
): () => void {
  if (typeof window === "undefined") return () => {};
  const storage = options.storage ?? window.sessionStorage;
  const key = options.key ?? "kwiva:scroll";
  const target = options.target ?? window;
  const previousRestoration = window.history?.scrollRestoration;
  if (window.history !== undefined) window.history.scrollRestoration = "manual";
  let frame: number | undefined;
  const unsubscribeStart = events.on("start", () => {
    const offsets = readOffsets(storage, key);
    offsets[window.location.pathname + (window.location.search ?? "")] =
      target.scrollY;
    try {
      storage.setItem(key, JSON.stringify(offsets));
    } catch {
      // Storage quota/disabled: restoration degrades to top.
    }
  });
  const unsubscribeFinish = events.on("finish", (payload) => {
    const url = new URL(payload.url, window.location.origin);
    const offset =
      readOffsets(storage, key)[url.pathname + (url.search ?? "")] ?? 0;
    if (frame !== undefined && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(frame);
    }
    frame = requestAnimationFrame(() => {
      frame = undefined;
      target.scrollTo({ top: offset, behavior: "instant" });
    });
  });
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
    if (frame !== undefined && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(frame);
    }
    if (window.history !== undefined && previousRestoration !== undefined) {
      window.history.scrollRestoration = previousRestoration;
    }
  };
}
