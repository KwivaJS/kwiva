// Navigation tree and breadcrumb derivation for the Panel shell.

import type { PanelManifest, PanelNavDescriptor } from "../manifest";

export interface Breadcrumb {
  readonly label: string;
  readonly href?: string;
}

export function navOf(manifest: PanelManifest): readonly PanelNavDescriptor[] {
  return manifest.navigation;
}

export function breadcrumbsOf(
  manifest: PanelManifest,
  pathname: string
): Breadcrumb[] {
  const crumbs: Breadcrumb[] = [];
  for (const item of manifest.navigation) {
    if (pathname.startsWith(item.href))
      crumbs.push({ label: item.label, href: item.href });
    for (const child of item.children ?? []) {
      if (pathname.startsWith(child.href))
        crumbs.push({ label: child.label, href: child.href });
    }
  }
  return crumbs;
}
