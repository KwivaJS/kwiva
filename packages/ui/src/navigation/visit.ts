// Soft visits (V3) — one monotonic sequence, one abortable fetch, one commit.
//
// A later visit cancels the earlier request; stale results are discarded by
// the sequence guard before they can touch history, state, or metadata. Valid
// envelopes with 400/404/500 statuses render a local boundary; only
// unrecoverable transport/parse errors degrade to a full document load.

import { matchPattern, matchRoute } from "../routing";
import type { RouteTree } from "../routing";
import { focusAndAnnounce } from "./a11y";
import {
  DEFAULT_STALE_TIME,
  dedupeRouteFetch,
  identityOf,
  readRouteCache,
  scopeRouteCache,
  writeRouteCache,
  type RouteCacheOptions,
} from "./cache";
import { applyHead } from "./head";
import { writeSnapshot } from "./history";
import {
  fetchEnvelope,
  mergePreserved,
  pathnameOf,
  type BundledPage,
  type PageEnvelope,
  type PageState,
  type RouteBlocker,
  type RouterEvents,
  type VisitOptions,
} from "./navigation";
import { cacheInputsFor, pageForTarget, publishPending } from "./visit-support";

const MAX_REDIRECTS = 5;

/** Everything a visit needs from the hydrated tree. */
export interface VisitRuntime {
  readonly pages: ReadonlyArray<BundledPage>;
  readonly tree?: RouteTree;
  readonly events: RouterEvents;
  readonly current: () => PageState;
  readonly onState: (state: PageState) => void;
  readonly blockers: () => ReadonlySet<RouteBlocker>;
  /** Opt-in View Transitions API around state commit. */
  readonly viewTransitions?: boolean;
  /** Load lazy page/layout modules for the next state; false triggers reload. */
  readonly ensureModules?: (pathname: string) => Promise<boolean>;
  /** Freshness window (ms), or a per-URL resolver (page `staleTime`). */
  readonly staleTime?: number | ((url: string) => number | undefined);
  /** Retention window (ms), or a per-URL resolver (page `gcTime`). */
  readonly gcTime?: number | ((url: string) => number | undefined);
  /** Current history position (monotonic). */
  readonly historyIndex?: HistoryIndex;
}

/** The visit function plus explicit cancellation. */
export interface VisitFunction {
  (url: string, options?: VisitOptions): Promise<void>;
  abort(): void;
}

/** History position accessors shared by visits and popstate handling. */
export interface HistoryIndex {
  readonly read: () => number;
  readonly write: (index: number) => void;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/** Normalize an absolute/same-origin redirect to an app-relative target. */
function redirectTarget(redirect: string, base: string): string {
  const origin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const resolved = new URL(redirect, new URL(base, origin).href);
  return `${resolved.pathname}${resolved.search}`;
}

/** Resolve v2 route metadata, falling back to the envelope's legacy fields. */
function routeMetadata(
  envelope: PageEnvelope,
  pathname: string,
  runtime: VisitRuntime
): { pattern: string; params: Record<string, string>; routeId?: string } {
  const match =
    runtime.tree === undefined ? null : matchRoute(runtime.tree, pathname);
  // `matchRoute` is authoritative when a tree is generated; legacy envelopes
  // fall back to their component/pattern fields (a 404 URL need not match).
  const pattern =
    match?.pattern ?? envelope.pattern ?? envelope.component ?? "";
  return {
    pattern,
    params:
      match?.params ?? envelope.params ?? matchPattern(pattern, pathname) ?? {},
    routeId: match?.matches.at(-1)?.node.id ?? envelope.routeId,
  };
}

/** Publish committed state, optionally through the View Transitions API. */
function publish(next: PageState, runtime: VisitRuntime): void {
  const update = (): void => {
    runtime.onState(next);
    applyHead(next.head);
    focusAndAnnounce(next.url);
  };
  const doc = typeof document === "undefined" ? undefined : document;
  const start = doc as Document & {
    startViewTransition?: (callback: () => void) => void;
  };
  if (
    runtime.viewTransitions === true &&
    typeof start?.startViewTransition === "function"
  ) {
    start.startViewTransition(update);
    return;
  }
  update();
}

/** Which boundary handles a non-200 status. */
function boundaryOf(status: number): PageState["boundary"] {
  if (status === 404) return "notFound";
  if (status === 400 || status === 500) return "error";
  return undefined;
}

/** Build and commit the next page state for a loaded envelope. */
function commit(
  envelope: PageEnvelope,
  target: string,
  options: VisitOptions,
  runtime: VisitRuntime,
  visitId: number
): void {
  const status = envelope.status ?? 200;
  const pathname = pathnameOf(envelope.url || target);
  const { pattern, params, routeId } = routeMetadata(
    envelope,
    pathname,
    runtime
  );
  const match = envelope.matches?.find((entry) => entry.data !== undefined);
  const data = (match?.data ?? envelope.props) as Record<string, unknown>;
  const next: PageState = {
    url: envelope.url,
    component: envelope.component || pattern,
    props: mergePreserved(runtime.current().props, data, options.preserveState),
    // A fresh envelope carries the current identity; keep the old one when the
    // server omitted it (legacy v1 envelopes).
    session:
      envelope.session === undefined
        ? runtime.current().session
        : (envelope.session as PageState["session"]),
    ...(envelope.head !== undefined ? { head: envelope.head } : {}),
    ...(pattern !== "" ? { pattern } : {}),
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(routeId !== undefined ? { routeId } : {}),
    ...(envelope.search !== undefined ? { search: envelope.search } : {}),
    ...(envelope.layoutData !== undefined
      ? { layoutData: envelope.layoutData }
      : {}),
    ...(envelope.layouts !== undefined ? { layouts: envelope.layouts } : {}),
    ...(status !== 200 ? { status } : {}),
    ...(boundaryOf(status) !== undefined
      ? { boundary: boundaryOf(status) }
      : {}),
    ...(match?.error !== undefined
      ? { error: new Error(match.error.message) }
      : {}),
  };
  const previousIndex = runtime.historyIndex?.read() ?? 0;
  const nextIndex =
    options.replace === true ? previousIndex : previousIndex + 1;
  runtime.historyIndex?.write(nextIndex);
  // A visit may change identity (login/logout). Drop cached data from the old
  // scope before anything is written under the new one.
  if (identityOf(next.session) !== identityOf(runtime.current().session)) {
    scopeRouteCache(identityOf(next.session));
  }
  const snapshot = {
    version: 1 as const,
    url: next.url,
    index: nextIndex,
    data: next.props,
    ...(routeId !== undefined ? { routeId } : {}),
    ...(pattern !== "" ? { pattern } : {}),
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(envelope.search !== undefined ? { search: envelope.search } : {}),
    ...(next.layoutData !== undefined ? { layoutData: next.layoutData } : {}),
    ...(next.layouts !== undefined ? { layouts: next.layouts } : {}),
    ...(next.head !== undefined ? { head: next.head } : {}),
    ...(typeof window.scrollY === "number" ? { scrollY: window.scrollY } : {}),
  };
  if (options.replace === true) {
    writeSnapshot(window.history, snapshot);
  } else {
    window.history.pushState({}, "", next.url);
    writeSnapshot(window.history, snapshot);
  }
  publish(next, runtime);
  runtime.events.emit("finish", {
    url: next.url,
    visitId,
    status,
    ...(routeId !== undefined ? { routeId } : {}),
  });
}

/** Execute one visit under an existing controller and sequence number. */
async function runVisit(
  target: string,
  origin: string,
  options: VisitOptions,
  runtime: VisitRuntime,
  signal: AbortSignal,
  visitId: number,
  isCurrent: (id: number) => boolean
): Promise<void> {
  const {
    staleTime,
    deps,
    options: cacheOptions,
  } = cacheInputsFor(runtime, target);
  const fresh = readRouteCache(
    target,
    staleTime ?? DEFAULT_STALE_TIME,
    Date.now(),
    deps
  );
  let envelope: PageEnvelope;
  if (fresh !== undefined) {
    runtime.events.emit("cache-hit", { url: target, visitId });
    // Stamp the requested URL: a deps/canonical hit may carry an older
    // envelope URL (different search order or irrelevant search fields).
    envelope = { ...(fresh.data as PageEnvelope), url: target };
  } else {
    envelope = await dedupeRouteFetch(
      target,
      () => fetchEnvelope(target, { signal }),
      cacheOptions
    );
  }
  if (!isCurrent(visitId) || signal.aborted) {
    runtime.events.emit("abort", {
      url: origin,
      visitId,
      reason: "superseded",
    });
    return;
  }
  const depth = options.redirectDepth ?? 0;
  if (
    envelope.status === 302 &&
    envelope.redirect !== undefined &&
    depth < MAX_REDIRECTS
  ) {
    await runVisit(
      redirectTarget(envelope.redirect, target),
      origin,
      { ...options, replace: true, redirectDepth: depth + 1 },
      runtime,
      signal,
      visitId,
      isCurrent
    );
    return;
  }
  if (runtime.ensureModules !== undefined) {
    const ready = await runtime.ensureModules(
      pathnameOf(envelope.url || target)
    );
    if (!ready) throw new Error(`route module unavailable for "${target}"`);
  }
  commit(envelope, target, options, runtime, visitId);
}

/** Build the soft-visit function for one navigated tree. */
export function createVisit(runtime: VisitRuntime): VisitFunction {
  let sequence = 0;
  let controller: AbortController | undefined;

  const blocked = async (url: string): Promise<boolean> => {
    for (const blocker of runtime.blockers()) {
      try {
        if (await blocker(url, runtime.current().url)) return true;
      } catch {
        // A failing blocker must not freeze navigation.
      }
    }
    return false;
  };

  const visit = async (
    url: string,
    options: VisitOptions = {}
  ): Promise<void> => {
    runtime.events.emit("start", { url });
    if (await blocked(url)) {
      runtime.events.emit("blocked", { url });
      return;
    }
    const visitId = ++sequence;
    controller?.abort();
    const active = new AbortController();
    controller = active;
    // Slow visits to pages with a pending boundary publish it after
    // `pendingMs` (default 1000ms) instead of freezing the old screen.
    const pendingPage = pageForTarget(runtime, url);
    let pendingTimer: ReturnType<typeof setTimeout> | undefined;
    if (pendingPage?.page.pendingComponent !== undefined) {
      pendingTimer = setTimeout(() => {
        if (visitId === sequence) publishPending(runtime, url, pendingPage);
      }, pendingPage.page.pendingMs ?? 1000);
    }
    try {
      await runVisit(
        url,
        url,
        options,
        runtime,
        active.signal,
        visitId,
        (id) => id === sequence
      );
    } catch (error: unknown) {
      if (isAbortError(error)) {
        runtime.events.emit("abort", { url, visitId, error });
        return;
      }
      runtime.events.emit("error", { url, visitId, error });
      // Unresolvable visits degrade to a full reload (new document).
      window.location.assign(url);
    } finally {
      if (pendingTimer !== undefined) clearTimeout(pendingTimer);
    }
  };

  return Object.assign(visit, {
    abort: () => {
      controller?.abort();
      controller = undefined;
    },
  });
}

/** Prefetch a URL into the route cache (intended as `setLinkPrefetcher`). */
export function prefetchRoute(
  url: string,
  events?: RouterEvents,
  staleTime?: number,
  options?: RouteCacheOptions
): Promise<void> {
  if (readRouteCache(url, staleTime, Date.now(), options?.deps) !== undefined) {
    events?.emit("cache-hit", { url, reason: "prefetch" });
    return Promise.resolve();
  }
  events?.emit("prefetch", { url });
  return dedupeRouteFetch(url, () => fetchEnvelope(url), options)
    .then(() => undefined)
    .catch(() => undefined);
}

/** Refresh the cache entry for a URL after an explicit invalidation. */
export function refreshRoute(
  url: string,
  data: PageEnvelope,
  options?: RouteCacheOptions
): void {
  writeRouteCache(url, data, options);
}
