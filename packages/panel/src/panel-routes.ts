// One route model for Panel bases.
//
// `PanelConfig.route` is the primary base: the shell entry, RPC surface and
// shared pages live there, and the default panel is mounted there.
// `definePanel.route` is for ADDITIONAL panels (e.g. `/admin`); a panel may
// omit it only when it is the primary. Duplicates and nested bases are errors.

import type { PanelConfig } from "./config";

export interface ResolvedPanelRoute {
  readonly key: string;
  readonly name: string;
  readonly label: string;
  readonly route: string;
  readonly primary: boolean;
}

export interface PanelRouteResolution {
  readonly routes: readonly ResolvedPanelRoute[];
  readonly primary: ResolvedPanelRoute;
  readonly errors: readonly string[];
}

/** `/panel/` → `/panel`; `panel` → `/panel`; `` → `/`. */
export function normalizePanelRoute(route: string): string {
  const trimmed = route.trim().replace(/\/+$/, "");
  if (trimmed === "") return "/";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function isPrefixOf(base: string, other: string): boolean {
  return base !== other && (base === "/" || other.startsWith(`${base}/`));
}

/** Resolve every declared panel to a unique base path. */
export function resolvePanelRoutes(
  panels: readonly Record<string, unknown>[],
  config: PanelConfig
): PanelRouteResolution {
  const errors: string[] = [];
  const primaryRoute = normalizePanelRoute(config.route);
  const entries = panels.map((panel) => ({
    key: String(panel["key"] ?? panel["name"] ?? "Panel"),
    name: String(panel["name"] ?? panel["key"] ?? "Panel"),
    label: String(panel["label"] ?? "Panel"),
    route: normalizePanelRoute(String(panel["route"] ?? primaryRoute)),
  }));

  const byRoute = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    const existing = byRoute.get(entry.route);
    if (existing !== undefined) {
      errors.push(
        `duplicate panel base path ${entry.route} (${existing.name}, ${entry.name})`
      );
    } else {
      byRoute.set(entry.route, entry);
    }
  }

  const bases = [...byRoute.keys()].sort();
  for (let i = 0; i < bases.length; i += 1) {
    for (let j = i + 1; j < bases.length; j += 1) {
      const left = bases[i] ?? "/";
      const right = bases[j] ?? "/";
      if (isPrefixOf(left, right)) {
        errors.push(`panel base ${left} is a prefix of ${right}`);
      }
    }
  }

  let primary = byRoute.get(primaryRoute);
  if (primary === undefined) {
    if (entries.length > 0) {
      errors.push(`no panel is mounted at panel.route ${primaryRoute}`);
    }
    primary = {
      key: "Panel",
      name: "Panel",
      label: "Panel",
      route: primaryRoute,
    };
  } else if (
    config.defaultPanel !== undefined &&
    config.defaultPanel !== primary.name &&
    config.defaultPanel !== primary.key
  ) {
    errors.push(
      `defaultPanel ${config.defaultPanel} is not the panel mounted at ${primaryRoute}`
    );
  }

  const routes = entries.map((entry) => ({
    ...entry,
    primary: entry.route === primaryRoute,
  }));
  return {
    routes,
    primary: { ...primary, primary: true },
    errors,
  };
}
