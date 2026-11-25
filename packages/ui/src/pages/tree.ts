// Adapters that turn discovered pages/layouts into the generated tree shape.
// Used by the server fallback before codegen artifacts are wired in.

import { buildTree } from "../routing";
import type { RouteDescriptor } from "../routing";

import { layoutSegments, type DiscoveredLayout } from "./layout-resolution";
import type { DiscoveredPage } from "./pages";

/** Build route descriptors for discovered pages and layouts. */
export function pageDescriptors(
  pages: ReadonlyArray<DiscoveredPage>,
  layouts: ReadonlyArray<DiscoveredLayout>
): RouteDescriptor[] {
  const descriptors: RouteDescriptor[] = [
    {
      id: "layouts/root",
      kind: "layout",
      path: "/",
      mode: "prefix",
      source: "layouts/root.tsx",
    },
  ];
  for (const layout of layouts) {
    const segments = layoutSegments(layout.path);
    if (segments.length === 0) continue;
    descriptors.push({
      id: `layouts/${segments.join("/")}`,
      kind: "layout",
      path: `/${segments.join("/")}`,
      mode: "prefix",
      source: `layouts/${layout.path}`,
    });
  }
  for (const page of pages) {
    descriptors.push({
      id: page.source
        .replace(/\.(tsx|ts|jsx|js)$/, "")
        .split("\\")
        .join("/"),
      kind: "page",
      path: page.pattern,
      mode: "exact",
      source: page.source,
    });
  }
  descriptors.push({
    id: "not-found",
    kind: "notFound",
    path: "/404",
    mode: "exact",
    source: "generated",
  });
  return descriptors;
}

/** Build a ranked tree from discovered units. */
export function pageTree(
  pages: ReadonlyArray<DiscoveredPage>,
  layouts: ReadonlyArray<DiscoveredLayout>
) {
  return buildTree(pageDescriptors(pages, layouts));
}
