// Link — typed soft-navigating anchor (M4/V3).

import {
  createElement,
  useContext,
  type AnchorHTMLAttributes,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";

import { NavigationContext } from "./navigation";
import type { NeedsParams, ParamsOf, RoutePath } from "./register";

/** Query values accepted by `Link`'s `search` helper. */
export type LinkSearch = Record<
  string,
  string | number | boolean | null | undefined
>;

/** Shared anchor props; `params` becomes required per the route register. */
export interface LinkCommonProps<P extends RoutePath = RoutePath> extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
> {
  /** Registered route pattern (typed once codegen augments the register). */
  to: P;
  params?: ParamsOf<P>;
  /** Query values appended to the rendered anchor. */
  search?: LinkSearch;
  /**
   * Prefetch this route on hover/focus. `true` uses the registered prefetcher
   * (`setLinkPrefetcher`); a function overrides it per link.
   */
  prefetch?: boolean | ((href: string) => void);
  /** @deprecated Use `to`; retained as a legacy escape hatch for one major. */
  href?: string;
}

/** Props for `Link`. */
export type LinkProps<P extends RoutePath = RoutePath> = LinkCommonProps<P> &
  (NeedsParams<P> extends true
    ? { params: ParamsOf<P> }
    : { params?: ParamsOf<P> });

/** Interpolate template params and serialize `search` into an anchor href. */
export function compileHref(
  pattern: string,
  params?: Record<string, string>,
  search?: LinkSearch
): string {
  const path = pattern
    .split("/")
    .map((segment) => {
      if (segment === "*") return params?.["*"] ?? segment;
      if (!segment.startsWith(":")) return segment;
      const optional = segment.endsWith("?");
      const name = optional ? segment.slice(1, -1) : segment.slice(1);
      const value = params?.[name];
      // Absent optional params drop the segment; absent required params
      // stay literal (the previous escape-hatch behavior).
      if (value === undefined) return optional ? null : segment;
      return encodeURIComponent(value);
    })
    .filter((segment): segment is string => segment !== null)
    .join("/");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search ?? {})) {
    if (value !== undefined && value !== null) query.set(key, String(value));
  }
  const encoded = query.toString();
  return encoded === "" ? path : `${path}?${encoded}`;
}

let prefetcher: ((href: string) => void) | undefined;

/** Register the app-wide prefetcher (e.g. `prefetchRoute` from the client). */
export function setLinkPrefetcher(
  fn: ((href: string) => void) | undefined
): void {
  prefetcher = fn;
}

/**
 * Typed anchor: same-origin unmodified left-clicks soft-visit, modifiers/new-tab
 * and external URLs behave like a plain anchor. `to` types against the page
 * register once codegen runs (plain strings otherwise).
 */
export function Link<P extends RoutePath = RoutePath>({
  to,
  params,
  search,
  href,
  onClick,
  prefetch,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}: LinkProps<P>): ReactElement {
  const value = useContext(NavigationContext);
  const target = compileHref(
    to,
    params as Record<string, string> | undefined,
    search
  );
  const anchor = target || href || "#";
  const handleClick = (event: ReactMouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    // Plain-anchor semantics (ADR-0017 D3): these must never soft-visit.
    if (rest.target !== undefined && rest.target !== "_self") return;
    if (rest.download !== undefined) return;
    if (
      typeof rest.rel === "string" &&
      rest.rel.split(/\s+/).includes("external")
    ) {
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(anchor, window.location.origin);
    } catch {
      return;
    }
    if (resolved.origin !== window.location.origin) return;
    event.preventDefault();
    const target = resolved.pathname + resolved.search + resolved.hash;
    if (value === null) {
      window.location.assign(target);
      return;
    }
    void value.router.visit(target);
  };
  const runPrefetch = (): void => {
    if (typeof window === "undefined" || prefetch === false) return;
    if (typeof prefetch === "function") {
      prefetch(anchor);
      return;
    }
    prefetcher?.(anchor);
  };
  return createElement(
    "a",
    {
      ...rest,
      href: anchor,
      onClick: handleClick,
      onMouseEnter: (event: ReactMouseEvent<HTMLAnchorElement>) => {
        onMouseEnter?.(event);
        runPrefetch();
      },
      onFocus: (event: ReactFocusEvent<HTMLAnchorElement>) => {
        onFocus?.(event);
        runPrefetch();
      },
    },
    children
  );
}
