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
    for (const [url, offset] of Object.entries(value)) {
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
  const unsubscribeStart = events.on("start", () => {
    const offsets = readOffsets(storage, key);
    offsets[window.location.pathname] = target.scrollY;
    try {
      storage.setItem(key, JSON.stringify(offsets));
    } catch {
      // Storage quota/disabled: restoration degrades to top.
    }
  });
  const unsubscribeFinish = events.on("finish", (payload) => {
    const path = new URL(payload.url, window.location.origin).pathname;
    const offset = readOffsets(storage, key)[path] ?? 0;
    requestAnimationFrame(() => {
      target.scrollTo({ top: offset, behavior: "instant" });
    });
  });
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
  };
}
