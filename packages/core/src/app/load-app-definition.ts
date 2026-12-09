// loadAppDefinition — read the app's wiring file (ADR-0008, ADR-0108).
//
// `bootstrap/app.ts` is the documented `defineApp` point. Boot and the CLI
// use this helper so additive registrations (including `modules`) actually
// reach assembly; a missing file falls back to a name-only definition.

import { bunExists, bunFileUrl, bunJoinPath } from "../bun-native";
import type { AppDefinition } from "./define-app";

function isAppDefinition(value: unknown): value is AppDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { name?: unknown }).name === "string"
  );
}

/** Import `bootstrap/app.ts` under `root` when present. */
export async function loadAppDefinition(
  root: string = process.cwd(),
  fallbackName = "app"
): Promise<AppDefinition> {
  const file = bunJoinPath(root, "bootstrap", "app.ts");
  if (!(await bunExists(file))) return { name: fallbackName };
  const mod = (await import(bunFileUrl(file))) as {
    app?: unknown;
    default?: unknown;
  };
  const app = mod.app ?? mod.default;
  if (!isAppDefinition(app)) {
    throw new TypeError(
      `bootstrap/app.ts must export \`app\` (the defineApp record)`
    );
  }
  return app;
}
