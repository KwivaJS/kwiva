// `kwiva panel:doctor` — report conflicts, missing capabilities and drift.

import { bunExists, bunJoinPath } from "@kwivajs/core/bun-native";

import type { PanelConfig } from "../config";
import type { PanelManifest } from "../manifest";
import { resolvePanelRoutes } from "../panel-routes";
import { panelFolder, panelRoutesOf } from "./pages";

export interface PanelDoctorReport {
  readonly ok: boolean;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

const RESERVED_SLUGS = new Set([
  "pages",
  "tools",
  "settings",
  "notifications",
  "audit",
  "search",
  "imports",
  "exports",
  "_rpc",
]);

function descriptorConflicts(
  manifest: PanelManifest,
  config: PanelConfig
): string[] {
  const errors: string[] = [
    ...resolvePanelRoutes(manifest.panels, config).errors,
  ];
  const keys = new Set<string>();
  for (const group of [manifest.resources, manifest.pages, manifest.tools]) {
    for (const item of group) {
      const key = String(item["key"] ?? "");
      if (keys.has(key)) errors.push(`duplicate descriptor key ${key}`);
      keys.add(key);
    }
  }
  const slugs = new Set<string>();
  for (const resource of manifest.resources) {
    const slug = String(resource["slug"] ?? resource["key"] ?? "");
    if (slug === "") continue;
    if (slugs.has(slug)) errors.push(`duplicate resource slug ${slug}`);
    slugs.add(slug);
    if (RESERVED_SLUGS.has(slug))
      errors.push(`resource slug ${slug} is reserved by a Panel route`);
  }
  return errors;
}

async function layoutDrift(
  root: string,
  manifest: PanelManifest,
  config: PanelConfig
): Promise<string[]> {
  const warnings: string[] = [];
  for (const route of panelRoutesOf(manifest, config)) {
    const path = bunJoinPath(
      root,
      "src",
      "ui",
      "layouts",
      panelFolder(route),
      "index.tsx"
    );
    if (!(await bunExists(path)))
      warnings.push(
        `missing src/ui/layouts/${panelFolder(route)}/index.tsx — run kwiva panel:install`
      );
  }
  return warnings;
}

export async function doctorPanel(
  root: string,
  manifest: PanelManifest | undefined,
  config: PanelConfig
): Promise<PanelDoctorReport> {
  const warnings: string[] = [];
  const errors: string[] = [];
  if (manifest === undefined) {
    errors.push("no PanelManifest generated");
  } else {
    errors.push(...descriptorConflicts(manifest, config));
    warnings.push(...(await layoutDrift(root, manifest, config)));
    if (manifest.panels.length === 0)
      warnings.push("no definePanel descriptor found");
    if (manifest.resources.length === 0)
      warnings.push("no Panel resource descriptors found");
  }
  if (!config.features.dashboard && config.features.globalSearch === false)
    warnings.push("dashboard and global search are disabled");
  return { ok: errors.length === 0, warnings, errors };
}
