// Load the Panel build inputs (config + manifest) for CLI commands and codegen.
// One loader so `panel:build`, `panel:doctor`, `panel:install` and the boot seam
// agree on what the app contains.

import { discoverAppKind, loadConfig } from "@kwivajs/core";

import type { PanelConfig } from "../config";
import { buildPanelManifest, type PanelManifest } from "../manifest";
import { validatePanelConfig } from "../server/validate";

export interface PanelBuild {
  readonly config: PanelConfig;
  readonly manifest: PanelManifest;
}

/** Read the app's Panel section and lower its descriptors, if any. */
export async function loadPanelBuild(
  root: string,
  env: Record<string, string | undefined> = process.env as Record<
    string,
    string | undefined
  >
): Promise<PanelBuild | undefined> {
  const config = await loadConfig("src/config", root, env);
  const section = config["panel"];
  if (section === undefined) return undefined;
  const panel = validatePanelConfig(section);
  if (!panel.enabled) {
    return { config: panel, manifest: buildPanelManifest([], [], panel) };
  }
  const units = await discoverAppKind(root, "panel");
  const models = await discoverAppKind(root, "models");
  return { config: panel, manifest: buildPanelManifest(units, models, panel) };
}
