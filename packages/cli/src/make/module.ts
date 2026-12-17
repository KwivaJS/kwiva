// `kwiva make:module <scope>` — scaffold a feature module tree (ADR-0108).
//
// A module is a folder tree, not one file, so it has its own writer instead of
// the single-file `MAKE_TARGETS` path. Folders mirror the global app tree via
// `moduleFolderFor`, so new unit kinds appear automatically.

import { bunExists, bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";
import {
  DEFAULT_FOLDERS,
  MODULE_ROOT,
  moduleFolderFor,
  type UnitKind,
} from "@kwivajs/core";

import { kebabCase, pascalCase } from "./names";

/** The folders a module needs to boot a small feature. */
const MINIMAL_KINDS: readonly UnitKind[] = [
  "models",
  "services",
  "policies",
  "controllers",
  "middleware",
  "pages",
];

/** Folders that are not `UnitKind`s but are part of a complete module. */
const EXTRA_FOLDERS = [
  "http/contracts",
  "mcp/tools",
  "database/migrations",
  "database/seeders",
  "database/factories",
] as const;

export interface WriteModuleOptions {
  readonly force?: boolean;
  readonly dryRun?: boolean;
  /** Create every mirrored kind plus database/MCP/contract folders. */
  readonly all?: boolean;
}

export interface WriteModuleResult {
  readonly relativePath: string;
  readonly created: boolean;
  readonly files: string[];
}

function starterModule(scope: string): string {
  return `import { defineModule } from "@kwivajs/core";

export const ${pascalCase(scope)}Module = defineModule({
  prefix: "/${scope}",
});
`;
}

/**
 * Write `src/modules/<scope>/module.ts` plus an `index.ts` in every created
 * folder. Refuses to overwrite an existing module unless `force` is set.
 */
export async function writeModule(
  root: string,
  rawName: string,
  options: WriteModuleOptions = {}
): Promise<WriteModuleResult> {
  const scope = kebabCase(rawName.trim());
  if (scope.length === 0 || scope.includes("/")) {
    throw new TypeError("a module name must be one kebab-case folder name");
  }
  const moduleRoot = bunJoinPath(root, MODULE_ROOT, scope);
  const definition = bunJoinPath(moduleRoot, "module.ts");
  if ((await bunExists(definition)) && options.force !== true) {
    throw new TypeError(`${MODULE_ROOT}/${scope}/module.ts already exists`);
  }

  const kinds =
    options.all === true
      ? (Object.keys(DEFAULT_FOLDERS) as UnitKind[])
      : MINIMAL_KINDS;
  const folders = new Set<string>(kinds.map((kind) => moduleFolderFor(kind)));
  if (options.all === true) {
    for (const folder of EXTRA_FOLDERS) folders.add(folder);
  }

  const files: string[] = [];
  const write = async (relative: string, content: string): Promise<void> => {
    const path = bunJoinPath(root, relative);
    if ((await bunExists(path)) && options.force !== true) {
      files.push(relative);
      return;
    }
    if (options.dryRun !== true) await bunWriteText(path, content);
    files.push(relative);
  };

  await write(`${MODULE_ROOT}/${scope}/module.ts`, starterModule(scope));
  for (const folder of [...folders].sort()) {
    await write(
      `${MODULE_ROOT}/${scope}/${folder}/index.ts`,
      `// ${scope}/${folder} barrel\n`
    );
  }
  return {
    relativePath: `${MODULE_ROOT}/${scope}/module.ts`,
    created: options.dryRun !== true,
    files: files.sort(),
  };
}
