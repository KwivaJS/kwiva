// Config sections — validation/application is owned by the shared boot seam
// (`@kwivajs/testing/boot`); the CLI keeps only its load convenience wrapper so
// existing callers and exports stay unchanged.

import { loadConfig, type ConfigDefinition } from "@kwivajs/core";
import { applyConfigSections } from "@kwivajs/testing/boot";

export { applyConfigSections } from "@kwivajs/testing/boot";

function env(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>;
}

/** Load and apply the app config (single home for section wiring). */
export async function loadAppConfig(root: string): Promise<ConfigDefinition> {
  const config = await loadConfig("src/config", root, env());
  applyConfigSections(config);
  return config;
}
