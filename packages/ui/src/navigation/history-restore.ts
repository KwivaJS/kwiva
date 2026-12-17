// Popstate handling: blockers first, then snapshot restore or a replacing visit.

import { useEffect, useRef } from "react";

import { focusAndAnnounce } from "./a11y";
import { applyHead } from "./head";
import { readSnapshot } from "./history";
import type { PageState, RouteBlocker, RouterEvents } from "./navigation";
import type { VisitFunction } from "./visit";

/** Run blockers for one URL; a failing blocker never freezes navigation. */
async function blockedBy(
  blockers: ReadonlySet<RouteBlocker>,
  url: string,
  currentUrl: string
): Promise<boolean> {
  for (const blocker of blockers) {
    try {
      if (await blocker(url, currentUrl)) return true;
    } catch {
      // Ignore: a broken blocker must not block navigation.
    }
  }
  return false;
}

/** Restore a valid snapshot into page state (no fetch). */
export function restoreSnapshot(
  snapshot: NonNullable<ReturnType<typeof readSnapshot>>,
  previous: PageState
): PageState {
  const props =
    typeof snapshot.data === "object" &&
    snapshot.data !== null &&
    !Array.isArray(snapshot.data)
      ? (snapshot.data as Record<string, unknown>)
      : previous.props;
  return {
    ...previous,
    url: snapshot.url,
    component: snapshot.pattern ?? previous.component,
    props,
    head: snapshot.head,
    pattern: snapshot.pattern ?? previous.pattern,
    params: snapshot.params ?? previous.params,
    routeId: snapshot.routeId ?? previous.routeId,
    search: snapshot.search ?? previous.search,
    layoutData: snapshot.layoutData ?? previous.layoutData,
    layouts: snapshot.layouts ?? previous.layouts,
    status: undefined,
    boundary: undefined,
  };
}

/**
 * Own the popstate listener. A blocker can cancel back/forward: when the
 * target entry has an index, the browser is sent back to the current one;
 * otherwise the current URL is restored in place (foreign entry).
 */
export function useHistoryRestore(
  visit: VisitFunction,
  events: RouterEvents,
  current: () => PageState,
  setPageState: (next: PageState) => void,
  blockers: () => ReadonlySet<RouteBlocker>,
  historyIndex: { current: number }
): void {
  const suppressNext = useRef(false);
  useEffect(() => {
    const onPopState = (): void => {
      if (suppressNext.current) {
        suppressNext.current = false;
        return;
      }
      const url = window.location.pathname + window.location.search;
      const snapshot = readSnapshot(window.history.state);
      void (async () => {
        if (await blockedBy(blockers(), url, current().url)) {
          events.emit("blocked", { url });
          const target = snapshot?.index;
          const from = historyIndex.current;
          if (target !== undefined && target !== from) {
            // Return to the entry the app is still rendering.
            suppressNext.current = true;
            window.history.go(from - target);
          } else {
            window.history.replaceState(
              window.history.state,
              "",
              current().url
            );
          }
          return;
        }
        if (
          snapshot !== undefined &&
          snapshot.url === url &&
          snapshot.data !== undefined
        ) {
          const next = restoreSnapshot(snapshot, current());
          historyIndex.current = snapshot.index ?? historyIndex.current;
          setPageState(next);
          applyHead(next.head);
          events.emit("restore", { url });
          focusAndAnnounce(url);
          if (typeof snapshot.scrollY === "number") {
            window.scrollTo({ top: snapshot.scrollY, behavior: "instant" });
          }
          return;
        }
        void visit(url, { replace: true });
      })();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      visit.abort();
    };
  }, [visit, events, current, setPageState, blockers]);
}
