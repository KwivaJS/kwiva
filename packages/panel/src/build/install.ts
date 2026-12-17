// `kwiva panel:install` — idempotent scaffold for the Panel layout and config.
// The layout is a thin wrapper; the reference shell is `@kwivajs/panel/layout`.

import { bunExists, bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";

import { panelBase, panelFolder } from "./pages";

const LAYOUT_MARKER = "@kwiva-generated panel-layout";

function layoutSource(navFolder: string): string {
  return `// ${LAYOUT_MARKER}
// Framework-managed: configure src/config/panel.ts, or run
// \`kwiva publish panel-layout\` to eject this file and own it.
// The reference anatomy lives in @kwivajs/panel/layout.
import { PanelLayout } from "@kwivajs/panel/layout";
import type { LayoutProps } from "@kwivajs/ui";

import {
  PANEL_BRAND,
  PANEL_HEADER,
  PANEL_LAYOUT,
  PANEL_NAV,
  PANEL_THEME,
} from "../../../.kwiva/pages/${navFolder}/nav.gen";

export default function PanelLayoutRoute(props: LayoutProps) {
  return (
    <PanelLayout
      {...props}
      nav={PANEL_NAV}
      brand={PANEL_BRAND}
      theme={PANEL_THEME}
      header={PANEL_HEADER}
      layout={PANEL_LAYOUT}
    />
  );
}
`;
}

const CONFIG = `import { defineConfig } from "@kwivajs/core";
import type { PanelConfig } from "@kwivajs/panel";

export default defineConfig<PanelConfig>({ enabled: true });
`;

export interface InstallPanelOptions {
  /** Panel base paths, primary first (default: `/panel`). */
  readonly routes?: readonly string[];
}

/** Write one layout per Panel base, the config stub, and ignore generated pages. */
export async function installPanel(
  root: string,
  options: InstallPanelOptions = {}
): Promise<string[]> {
  const routes = (options.routes ?? ["/panel"]).map(panelBase);
  const primary = panelFolder(routes[0] ?? "/panel");
  const written: string[] = [];
  const targets: Array<{ path: string; source: string }> = [];
  for (const route of new Set(routes)) {
    targets.push({
      path: bunJoinPath(
        root,
        "src",
        "ui",
        "layouts",
        panelFolder(route),
        "index.tsx"
      ),
      source: layoutSource(primary),
    });
  }
  targets.push({
    path: bunJoinPath(root, "src", "config", "panel.ts"),
    source: CONFIG,
  });
  for (const item of targets) {
    const current = (await bunExists(item.path))
      ? await Bun.file(item.path).text()
      : undefined;
    // Config stub: write once. Layout: rewrite while managed, never touch a
    // published override.
    const managed =
      current === undefined ||
      (item.path.endsWith("index.tsx") && current.includes(LAYOUT_MARKER));
    if (managed) await bunWriteText(item.path, item.source);
    written.push(item.path);
  }
  const ignore = bunJoinPath(root, ".gitignore");
  const existing = (await bunExists(ignore))
    ? await Bun.file(ignore).text()
    : "";
  const entry = `/src/.kwiva/pages/${primary}/`;
  if (!existing.includes(entry)) {
    await bunWriteText(
      ignore,
      `${existing}${existing.endsWith("\n") || existing === "" ? "" : "\n"}${entry}\n`
    );
    written.push(ignore);
  }
  return written;
}

/** Eject the Panel layout so the app owns it (`kwiva publish panel-layout`). */
export async function publishPanelLayout(
  root: string,
  route = "/panel"
): Promise<string> {
  const folder = panelFolder(route);
  const path = bunJoinPath(root, "src", "ui", "layouts", folder, "index.tsx");
  const source = layoutSource(folder).replace(
    LAYOUT_MARKER,
    "Published panel layout (app-owned)"
  );
  await bunWriteText(path, source);
  return path;
}
