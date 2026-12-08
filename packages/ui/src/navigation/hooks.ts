// Navigation hooks (V3) — typed targets, route state, blockers, validation.

import { useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  parseWithSchema,
  tryParseWithSchemaSync,
  type StandardSchema,
  type SyncParseResult,
} from "@kwiva/core/standard-schema";

import { matchPattern } from "../routing";
import { compileHref } from "./link";
import {
  NavigationContext,
  pathnameOf,
  useRouter,
  type RouteBlocker,
  type RouteBoundary,
  type NavigationContextValue,
  type VisitOptions,
} from "./navigation";
import type { ParamsOf, RoutePath } from "./register";

function context(): NavigationContextValue {
  const value = useContext(NavigationContext);
  if (value === null) {
    throw new Error("navigation hooks must be used inside hydrateApp");
  }
  return value;
}

/** Options for a typed `useNavigate` call. */
export interface NavigateOptions<
  P extends RoutePath = RoutePath,
> extends VisitOptions {
  params?: ParamsOf<P>;
  search?: Record<string, string | number | boolean | null | undefined>;
}

/** Navigate to a registered path with params interpolated into the URL. */
export type NavigateFunction = <P extends RoutePath>(
  to: P,
  options?: NavigateOptions<P>
) => Promise<void>;

/** Typed programmatic navigation. */
export function useNavigate(): NavigateFunction {
  const router = useRouter();
  return useCallback(
    (to: RoutePath, options?: NavigateOptions) => {
      const href = compileHref(to, options?.params, options?.search);
      return router.visit(href, options);
    },
    [router]
  ) as NavigateFunction;
}

/** Path params of the current match. */
export function useParams<TParams = Record<string, string>>(): TParams {
  return (context().params ?? {}) as TParams;
}

/** Stable empty search object (a fresh `{}` per render would loop effects). */
const EMPTY_SEARCH: Record<string, unknown> = Object.freeze({});

interface ParsedSearch<TSearch> {
  readonly raw: unknown;
  readonly schema: unknown;
  readonly value: TSearch;
}

/** Validated search object of the current route. */
export function useSearch<TSearch = Record<string, unknown>>(): TSearch {
  const value = context();
  const raw = value.search ?? EMPTY_SEARCH;
  const schema = value.page?.validateSearch as
    StandardSchema<TSearch> | undefined;
  const [parsed, setParsed] = useState<ParsedSearch<TSearch> | undefined>(
    undefined
  );

  // Synchronous schemas (the common case) parse during render — no raw
  // first paint. Async schemas (`async` refinements) fall through to the
  // effect below and behave as before.
  const sync: SyncParseResult<TSearch> | undefined = useMemo(
    () =>
      schema === undefined ? undefined : tryParseWithSchemaSync(schema, raw),
    [schema, raw]
  );

  useEffect(() => {
    if (schema === undefined || sync?.state !== "async") return;
    let live = true;
    void parseWithSchema(schema, raw)
      .then((result) => {
        if (live) setParsed({ raw, schema, value: result });
      })
      .catch(() => {
        if (live) setParsed({ raw, schema, value: raw as TSearch });
      });
    return () => {
      live = false;
    };
  }, [schema, raw, sync?.state]);

  // No schema: parse is identity, so return directly instead of via state.
  if (schema === undefined) return raw as TSearch;
  if (sync?.state === "value") return sync.value;
  if (sync?.state === "invalid") return raw as TSearch;
  // Ignore a result produced for an older search object or schema.
  if (parsed !== undefined && parsed.raw === raw && parsed.schema === schema) {
    return parsed.value;
  }
  return raw as TSearch;
}

/** Route identity and status of the current page. */
export interface RouteInfo {
  readonly url: string;
  readonly pathname: string;
  readonly routeId?: string;
  readonly pattern?: string;
  readonly params: Record<string, string>;
  readonly search: Record<string, unknown>;
  readonly status: number;
  readonly boundary?: RouteBoundary;
}

/** Current route identity (pattern/params/routeId/status). */
export function useRoute(): RouteInfo {
  const value = context();
  return {
    url: value.url,
    pathname: pathnameOf(value.url),
    ...(value.routeId !== undefined ? { routeId: value.routeId } : {}),
    ...(value.pattern !== undefined ? { pattern: value.pattern } : {}),
    params: value.params ?? {},
    search: value.search ?? {},
    status: value.status ?? 200,
    ...(value.boundary !== undefined ? { boundary: value.boundary } : {}),
  };
}

/** Current location (pathname, parsed search, full app-relative URL). */
export interface LocationInfo {
  readonly url: string;
  readonly pathname: string;
  readonly search: Record<string, unknown>;
}

/** Current location without relying on `window` state. */
export function useLocation(): LocationInfo {
  const value = context();
  return {
    url: value.url,
    pathname: pathnameOf(value.url),
    search: value.search ?? {},
  };
}

/** Params for a pattern on the current URL, or `null` when it does not match. */
export function useMatch(pattern: string): Record<string, string> | null {
  const value = context();
  return matchPattern(pattern, pathnameOf(value.url));
}

/** Coarse visit progress derived from router events. */
export type NavigationStatus =
  | "idle"
  | "loading"
  | "finished"
  | "error"
  | "aborted"
  | "blocked"
  | "restored";

export interface NavigationState {
  readonly status: NavigationStatus;
  readonly isLoading: boolean;
  readonly isNavigating: boolean;
}

/** Subscribe to router events for loading/error UI. */
export function useNavigation(): NavigationState {
  const router = useRouter();
  const [status, setStatus] = useState<NavigationStatus>("idle");

  useEffect(() => {
    const offs = [
      router.on("start", () => setStatus("loading")),
      router.on("finish", () => setStatus("finished")),
      router.on("error", () => setStatus("error")),
      router.on("abort", () => setStatus("aborted")),
      router.on("blocked", () => setStatus("blocked")),
      router.on("restore", () => setStatus("restored")),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [router]);

  return useMemo(
    () => ({
      status,
      isLoading: status === "loading",
      isNavigating: status === "loading" || status === "finished",
    }),
    [status]
  );
}

/** Register a visit blocker for the lifetime of the component. */
export function useBlocker(blocker: RouteBlocker, enabled = true): void {
  const router = useRouter();
  useEffect(() => {
    if (!enabled || router.block === undefined) return;
    return router.block(blocker);
  }, [router, blocker, enabled]);
}
