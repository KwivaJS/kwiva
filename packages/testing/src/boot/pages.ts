// Pages controller assembly for the shared boot seam (ADR-0024).
//
// Discovered page units + layouts compile into ONE `@kwivajs/http` fallback
// controller. The query-rendering adapter comes from `@kwivajs/client`; the UI
// renderer only drives its opaque lifecycle (create → flush → dehydrate).

import type { UnitRegistry } from "@kwivajs/core";
import type { Controller } from "@kwivajs/http";
import { pagesFromRegistry } from "@kwivajs/ui";
import { createPagesController, discoverLayouts } from "@kwivajs/ui/server";

import type { BootAppRootOptions } from "./boot-app-root";
import { serverQueryRendering } from "./query-client";

/** The boot options page assembly reads. */
export type PagesOptions = Pick<
  BootAppRootOptions,
  "assets" | "clientScript" | "extraScripts" | "pageMiddleware"
>;

/** Build the pages controller from discovered page units and layouts. */
export async function pagesControllerFor(
  registry: UnitRegistry,
  root: string,
  options: PagesOptions
): Promise<{ controller: Controller; count: number }> {
  const discovered = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  // Page modules stay isomorphic; server-only middleware is attached to the
  // discovered page entry here, ahead of the renderer's middleware pass.
  const pages =
    options.pageMiddleware === undefined
      ? discovered
      : discovered.map((entry) => {
          const injected = options.pageMiddleware?.(entry.pattern);
          return injected === undefined || injected.length === 0
            ? entry
            : {
                ...entry,
                page: {
                  ...entry.page,
                  middleware: [...injected, ...entry.page.middleware],
                },
              };
        });
  const layouts = await discoverLayouts(root);
  return {
    controller: createPagesController(pages, {
      layouts,
      queryRendering: serverQueryRendering(),
      clientScript: options.clientScript ?? "/__kwiva/client.js",
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.assets !== undefined ? { assets: options.assets } : {}),
    }),
    count: pages.length,
  };
}
