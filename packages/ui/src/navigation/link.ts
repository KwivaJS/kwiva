// Link — typed soft-navigating anchor (M4).

import {
  createElement,
  useContext,
  type AnchorHTMLAttributes,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";

import { NavigationContext } from "./navigation";

export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  /**
   * Prefetch this href on hover/focus. `true` uses the registered prefetcher
   * (`setLinkPrefetcher`); a function overrides it per link.
   */
  prefetch?: boolean | ((href: string) => void);
}

let prefetcher: ((href: string) => void) | undefined;

/** Register the app-wide prefetcher (e.g. `prefetchRoute` from the client). */
export function setLinkPrefetcher(
  fn: ((href: string) => void) | undefined
): void {
  prefetcher = fn;
}

/**
 * Typed anchor: same-origin left-clicks soft-visit, modifiers/new-tab and
 * external URLs behave like a plain anchor. `href` types against the page
 * tree when codegen runs (plain strings otherwise).
 */
export function Link({
  href,
  onClick,
  prefetch,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}: LinkProps): ReactElement {
  const value = useContext(NavigationContext);
  const handleClick = (event: ReactMouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0) return;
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
    let target: URL;
    try {
      target = new URL(href, window.location.origin);
    } catch {
      return;
    }
    if (target.origin !== window.location.origin) return;
    event.preventDefault();
    if (value === null) {
      window.location.assign(target.pathname + target.search);
      return;
    }
    void value.router.visit(target.pathname + target.search);
  };
  const runPrefetch = (): void => {
    if (typeof window === "undefined") return;
    if (prefetch === false) return;
    if (typeof prefetch === "function") {
      prefetch(href);
      return;
    }
    prefetcher?.(href);
  };
  return createElement(
    "a",
    {
      ...rest,
      href,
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
