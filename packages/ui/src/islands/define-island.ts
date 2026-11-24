// Islands — opt-in client hydration for SSR subtrees (R2b Wave 3).

import { stringify } from "devalue";
import { createElement, type ComponentType, type ReactElement } from "react";

export type IslandHydration = "load" | "idle" | "visible" | "never";

export interface DefineIslandOptions {
  /** Stable marker key (`data-kwiva-island`). Required. */
  readonly name: string;
  /** When the client hydrates the island (default `load`). */
  readonly hydrate?: IslandHydration;
  /** Props used when none are supplied at render time. */
  readonly defaultProps?: Record<string, unknown>;
}

export interface Island<
  TProps extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly name: string;
  readonly component: ComponentType<TProps>;
  readonly hydrate: IslandHydration;
  readonly defaultProps: TProps;
}

/** Declare an island: server-rendered, selectively hydrated. */
export function defineIsland<
  TProps extends Record<string, unknown> = Record<string, unknown>,
>(
  component: ComponentType<TProps>,
  options: DefineIslandOptions
): Island<TProps> {
  if (options.name.trim() === "") {
    throw new Error("island name must not be empty");
  }
  return {
    name: options.name,
    component,
    hydrate: options.hydrate ?? "load",
    defaultProps: (options.defaultProps ?? {}) as TProps,
  };
}

/**
 * Render an island placeholder. The server emits the component markup plus
 * `data-kwiva-island` (name, hydration strategy, serialized props).
 */
export function renderIsland<TProps extends Record<string, unknown>>(
  island: Island<TProps>,
  props: TProps = island.defaultProps
): ReactElement {
  return createElement(
    "div",
    {
      "data-kwiva-island": island.name,
      "data-kwiva-hydrate": island.hydrate,
      "data-kwiva-props": serializeIslandProps(props),
    },
    createElement(island.component, props)
  );
}

function serializeIslandProps(props: Record<string, unknown>): string {
  // devalue is XSS-safe by construction and round-trips Dates, undefined,
  // BigInts, and cycles that JSON.stringify would lose.
  return stringify(props);
}
