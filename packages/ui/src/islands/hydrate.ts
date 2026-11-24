// Island hydration — scans server markers and hydrates matching islands.

import { parse } from "devalue";
import { createElement, type ComponentType } from "react";
import { hydrateRoot } from "react-dom/client";

import type { Island, IslandHydration } from "./define-island";

const roots = new Set<{ unmount(): void }>();
const observers = new Set<IntersectionObserver>();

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
}

export interface HydrateIslandsOptions {
  readonly root?: ParentNode;
  readonly onError?: (error: unknown) => void;
}

type Registry = Readonly<
  Record<string, Island<Record<string, unknown>> | ComponentType<never>>
>;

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

/** Hydrate every `[data-kwiva-island]` with a registered component. */
export function hydrateIslands(
  registry: Registry,
  options: HydrateIslandsOptions = {}
): number {
  const scope = options.root ?? document;
  let count = 0;
  for (const element of scope.querySelectorAll("[data-kwiva-island]")) {
    const name = element.getAttribute("data-kwiva-island");
    if (name === null) continue;
    const entry = registry[name];
    if (entry === undefined) continue;
    const component =
      "component" in entry
        ? entry.component
        : (entry as ComponentType<Record<string, unknown>>);
    const strategy =
      (element.getAttribute("data-kwiva-hydrate") as IslandHydration | null) ??
      "load";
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
