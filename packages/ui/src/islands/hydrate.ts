// Island hydration — scans server markers and hydrates matching islands.

import { parse } from "devalue";
import { createElement, type ComponentType } from "react";
import { hydrateRoot } from "react-dom/client";

import type { Island, IslandHydration } from "./define-island";

const roots = new Set<{ unmount(): void }>();
const observers = new Set<IntersectionObserver>();
/** Island elements already owned by a hydration root (cleared on dispose). */
const owned = new Set<Element>();

/** Unmount hydrated islands and disconnect pending observers (tests, SPAs). */
export function disposeIslands(): void {
  for (const root of roots) {
    try {
      root.unmount();
    } catch {
      // Already unmounted — cleanup is best-effort.
    }
  }
  roots.clear();
  for (const observer of observers) observer.disconnect();
  observers.clear();
  owned.clear();
}

export interface HydrateIslandsOptions {
  readonly root?: ParentNode;
  readonly onError?: (error: unknown) => void;
}

type Registry = Readonly<
  Record<string, Island<Record<string, unknown>> | ComponentType<never>>
>;

const STRATEGIES: ReadonlySet<IslandHydration> = new Set([
  "load",
  "idle",
  "visible",
  "never",
]);

/** Validated hydration strategy (unknown markers fall back to `load`). */
function hydrationStrategy(element: Element): IslandHydration {
  const raw = element.getAttribute("data-kwiva-hydrate");
  return raw !== null && STRATEGIES.has(raw as IslandHydration)
    ? (raw as IslandHydration)
    : "load";
}

/** True when an ancestor island already owns this element's subtree. */
function insideOwnedIsland(element: Element): boolean {
  for (
    let node = element.parentElement;
    node !== null;
    node = node.parentElement
  ) {
    if (owned.has(node)) return true;
  }
  return false;
}

function whenReady(
  element: Element,
  strategy: IslandHydration,
  run: () => void
): void {
  if (strategy === "never") return;
  if (strategy === "load" || typeof window === "undefined") {
    run();
    return;
  }
  if (strategy === "idle") {
    const idle = (
      window as Window & {
        requestIdleCallback?: (cb: () => void) => number;
      }
    ).requestIdleCallback;
    if (idle !== undefined) idle(run);
    else setTimeout(run, 1);
    return;
  }
  if (typeof IntersectionObserver === "undefined") {
    run();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      observers.delete(observer);
      run();
    }
  });
  observers.add(observer);
  observer.observe(element);
}

function parseProps(element: Element): Record<string, unknown> {
  const raw = element.getAttribute("data-kwiva-props");
  if (raw === null) return {};
  try {
    const value: unknown = parse(raw);
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Hydrate every `[data-kwiva-island]` with a registered component.
 *
 * Returns the number of islands scheduled for hydration: markers without a
 * registered component, `data-kwiva-hydrate="never"` islands, islands already
 * hydrated, islands nested inside an owned island, and islands inside a
 * document already hydrated by `hydrateApp` are skipped.
 */
export function hydrateIslands(
  registry: Registry,
  options: HydrateIslandsOptions = {}
): number {
  const scope = options.root ?? document;
  let count = 0;
  for (const element of scope.querySelectorAll("[data-kwiva-island]")) {
    if (owned.has(element) || insideOwnedIsland(element)) continue;
    // One hydration owner per document: never create island roots inside a
    // tree that `hydrateApp` already owns.
    if (element.closest("[data-kwiva-hydrated]") !== null) continue;
    const name = element.getAttribute("data-kwiva-island");
    if (name === null) continue;
    const entry = registry[name];
    if (entry === undefined) continue;
    const strategy = hydrationStrategy(element);
    if (strategy === "never") continue;
    const component =
      "component" in entry
        ? entry.component
        : (entry as ComponentType<Record<string, unknown>>);
    owned.add(element);
    count += 1;
    whenReady(element, strategy, () => {
      try {
        const root = hydrateRoot(
          element,
          createElement(component, parseProps(element))
        );
        roots.add(root);
      } catch (error: unknown) {
        options.onError?.(error);
      }
    });
  }
  return count;
}
