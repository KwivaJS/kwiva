// Module definition discovery (ADR-0108).
//
// Scans `src/modules/<scope>/module.ts`, imports it, and requires exactly one
// exported `*Module` value tagged `kind: "module"`. A folder without
// `module.ts` is ignored so partial scaffolds do not break dev.

import {
  bunFileUrl,
  bunJoinPath,
  bunRelativePath,
  bunResolvePath,
  bunWalkFiles,
} from "../../bun-native";
import { isModuleDefinition } from "./define-module";
import { MODULE_ROOT } from "./folders";
import type { ModuleScope } from "./types";

/** Every valid `*Module` export of one `module.ts` file. */
function moduleExportsOf(
  exports: Record<string, unknown>,
  source: string
): Array<{ identity: string; definition: ReturnType<typeof asDefinition> }> {
  const found: Array<{
    identity: string;
    definition: ReturnType<typeof asDefinition>;
  }> = [];
  for (const [identity, value] of Object.entries(exports)) {
    if (!identity.endsWith("Module")) continue;
    if (!isModuleDefinition(value)) {
      throw new TypeError(
        `module "${identity}" (${source}) is not a ModuleDefinition — export the result of defineModule()`
      );
    }
    found.push({ identity, definition: asDefinition(value) });
  }
  return found;
}

function asDefinition(value: unknown): ModuleScope["definition"] {
  return value as ModuleScope["definition"];
}

/**
 * Discover enabled modules under `src/modules`. Throws when a `module.ts`
 * exports zero or multiple modules, or reuses an identity.
 */
export async function discoverModules(
  root: string = process.cwd()
): Promise<ModuleScope[]> {
  const abs = bunResolvePath(root, MODULE_ROOT);
  let files: string[];
  try {
    files = await bunWalkFiles(abs, { pattern: "*/module.ts" });
  } catch {
    return []; // no module tree
  }

  const modules: ModuleScope[] = [];
  const identities = new Map<string, string>();
  for (const file of files.sort()) {
    const scope = file.split("/")[0] as string;
    const absPath = bunJoinPath(abs, file);
    const source = bunRelativePath(root, absPath);
    const exports = (await import(bunFileUrl(absPath))) as Record<
      string,
      unknown
    >;
    const found = moduleExportsOf(exports, source);
    if (found.length !== 1) {
      const names = found.map((entry) => entry.identity).join(", ") || "(none)";
      throw new TypeError(
        `module file ${source} must export exactly one *Module definition (found: ${names})`
      );
    }
    const [entry] = found as [(typeof found)[number]];
    const previous = identities.get(entry.identity);
    if (previous !== undefined) {
      throw new TypeError(
        `module identity "${entry.identity}" is declared twice (${previous} vs ${source})`
      );
    }
    identities.set(entry.identity, source);
    if (entry.definition.enabled === false) continue;
    modules.push({
      name: scope,
      identity: entry.identity,
      source,
      definition: entry.definition,
    });
  }
  return modules;
}
