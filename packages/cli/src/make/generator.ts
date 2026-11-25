// `kwiva make:*` — compute and write one scaffold into its default folder.

import { bunJoinPath } from "@kwiva/core";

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

/** File stem with the construct suffix (`posts` + `Controller`). */
function fileStem(base: string, suffix: string): string {
  if (suffix.length === 0) return base;
  const tail = kebabCase(suffix);
  if (base === tail || base.endsWith(`-${tail}`)) return base;
  return `${base}-${tail}`;
}

/** Compute the file a generator would write (no I/O; testable). */
export function planConstruct(
  kind: MakeKind,
  rawName: string,
  now: Date = new Date()
): GeneratedFile {
  const name = rawName.trim();
  if (name.length === 0) {
    throw new TypeError("a name is required");
  }
  const target = MAKE_TARGETS[kind];
  const base = kebabCase(name);
  const stamp = timestamp(now);
  const stem = target.dated
    ? `${stamp}_${snakeCase(base)}`
    : fileStem(base, target.suffix);
  const context: TemplateContext = {
    className: withSuffix(pascalCase(name), target.suffix),
    fileBase: stem,
    base,
    snake: snakeCase(base),
    stamp,
  };
  return {
    relativePath: `${target.folder}/${stem}.${target.extension}`,
    content: renderTemplate(kind, context),
  };
}

/**
 * Bun.file/Bun.write are async, but `writeConstruct` is a sync public API.
 * A short `bun -e` child does the existence check + write synchronously
 * from the caller's perspective (no Node filesystem imports).
 */
function writeNewFileSync(path: string, content: string): boolean {
  const result = Bun.spawnSync(
    [
      "bun",
      "-e",
      [
        "const path = process.argv[1];",
        "if (await Bun.file(path).exists()) process.exit(3);",
        "await Bun.write(path, process.argv[2]);",
      ].join("\n"),
      path,
      content,
    ],
    { stdout: "ignore" }
  );
  if (result.exitCode === 3) return false;
  if (result.exitCode !== 0) {
    throw new TypeError(
      new TextDecoder().decode(result.stderr).trim() || "scaffold write failed"
    );
  }
  return true;
}

/** Write the scaffold, refusing to overwrite; returns the app-relative path. */
export function writeConstruct(
  root: string,
  kind: MakeKind,
  rawName: string,
  now: Date = new Date()
): string {
  const file = planConstruct(kind, rawName, now);
  const abs = bunJoinPath(root, file.relativePath);
  if (!writeNewFileSync(abs, file.content)) {
    throw new TypeError(`${file.relativePath} already exists`);
  }
  return file.relativePath;
}
