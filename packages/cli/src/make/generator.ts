// `kwiva make:*` — compute and write one scaffold into its default folder.

import { bunExists, bunJoinPath } from "@kwivajs/core/bun-native";
import { MODULE_ROOT, moduleRelativeFolder } from "@kwivajs/core";

import {
  kebabCase,
  pascalCase,
  snakeCase,
  timestamp,
  withSuffix,
} from "./names";
import { MAKE_TARGETS, type MakeKind } from "./registry";
import { renderTemplate, type TemplateContext } from "./templates";

export interface GeneratedFile {
  /** App-root-relative POSIX path (`src/app/models/post.ts`). */
  readonly relativePath: string;
  readonly content: string;
}

export interface WriteOptions {
  /** Overwrite an existing file instead of refusing. */
  readonly force?: boolean;
  /** Plan and validate only; do not write. */
  readonly dryRun?: boolean;
  /** Feature module scope (`src/modules/<module>/…`). */
  readonly module?: string;
}

export interface WriteResult {
  readonly relativePath: string;
  readonly created: boolean;
}

const RESERVED = new Set([
  "class",
  "const",
  "default",
  "delete",
  "enum",
  "export",
  "extends",
  "false",
  "function",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "return",
  "super",
  "this",
  "throw",
  "true",
  "type",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

function segmentsOf(rawName: string): string[] {
  const parts = rawName
    .trim()
    .split(/[\/\\]/)
    .map((part) => kebabCase(part))
    .filter((part) => part.length > 0);
  if (parts.length === 0) throw new TypeError("a name is required");
  return parts;
}

function fileStem(base: string, suffix: string): string {
  if (suffix.length === 0) return base;
  const tail = kebabCase(suffix);
  if (base === tail || base.endsWith(`-${tail}`)) return base;
  return `${base}-${tail}`;
}

function build(
  kind: MakeKind,
  rawName: string,
  now: Date,
  module?: string
): { file: GeneratedFile; context: TemplateContext } {
  const parts = segmentsOf(rawName);
  const baseName = parts[parts.length - 1] ?? "";
  if (RESERVED.has(baseName.toLowerCase())) {
    throw new TypeError(`the name "${baseName}" is reserved`);
  }
  const target = MAKE_TARGETS[kind];
  const folder =
    module === undefined
      ? target.folder
      : target.folder === "src/config"
        ? `${MODULE_ROOT}/${module}`
        : `${MODULE_ROOT}/${module}/${moduleRelativeFolder(target.folder)}`;
  const base = kebabCase(baseName);
  const stamp = timestamp(now);
  const joined = parts.join("_");
  const stem = target.dated
    ? `${stamp}_${snakeCase(joined)}`
    : fileStem(base, target.suffix);
  const className = withSuffix(pascalCase(baseName), target.suffix);
  const context: TemplateContext = {
    className,
    eventName: className.replace(/Listener$/, "Event"),
    modelName: className.replace(/Factory$/, ""),
    plainName: pascalCase(baseName),
    fileBase: stem,
    base,
    snake: snakeCase(joined),
    stamp,
  };
  const folders = target.dated
    ? folder.split("/")
    : [...folder.split("/"), ...parts.slice(0, -1)];
  const relativePath =
    module !== undefined && kind === "config"
      ? `${MODULE_ROOT}/${module}/config.ts`
      : `${folders.join("/")}/${stem}.${target.extension}`;
  return {
    context,
    file: {
      relativePath,
      content: renderTemplate(kind, context),
    },
  };
}

function substitute(stub: string, context: TemplateContext): string {
  return stub.replace(
    /{{\s*(className|eventName|modelName|plainName|base|snake|fileBase|stamp)\s*}}/g,
    (_all, key: string) => {
      const value = context[key as keyof TemplateContext];
      return typeof value === "string" ? value : "";
    }
  );
}

async function contentOf(
  root: string,
  kind: MakeKind,
  context: TemplateContext,
  fallback: string
): Promise<string> {
  const path = bunJoinPath(root, "stubs", `${kind}.stub`);
  if (!(await bunExists(path))) return fallback;
  return substitute(await Bun.file(path).text(), context);
}

/** Compute the file a generator would write (no I/O; testable). */
export function planConstruct(
  kind: MakeKind,
  rawName: string,
  now: Date = new Date(),
  module?: string
): GeneratedFile {
  return build(kind, rawName, now, module).file;
}

/** Write the scaffold, refusing to overwrite unless `force` is set. */
export async function writeConstruct(
  root: string,
  kind: MakeKind,
  rawName: string,
  options: WriteOptions = {},
  now: Date = new Date()
): Promise<WriteResult> {
  if (options.module !== undefined) {
    const definition = bunJoinPath(
      root,
      MODULE_ROOT,
      options.module,
      "module.ts"
    );
    if (!(await bunExists(definition))) {
      throw new TypeError(
        `module "${options.module}" does not exist (${MODULE_ROOT}/${options.module}/module.ts)`
      );
    }
  }
  const { file, context } = build(kind, rawName, now, options.module);
  const absolute = bunJoinPath(root, file.relativePath);
  if (
    !options.dryRun &&
    (await bunExists(absolute)) &&
    options.force !== true
  ) {
    throw new TypeError(`${file.relativePath} already exists`);
  }
  if (!options.dryRun) {
    await Bun.write(
      absolute,
      await contentOf(root, kind, context, file.content)
    );
  }
  return { relativePath: file.relativePath, created: options.dryRun !== true };
}
