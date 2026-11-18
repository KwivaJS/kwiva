// `kwiva make:*` — compute and write one scaffold into its default folder.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

/** Write the scaffold, refusing to overwrite; returns the app-relative path. */
export function writeConstruct(
  root: string,
  kind: MakeKind,
  rawName: string,
  now: Date = new Date()
): string {
  const file = planConstruct(kind, rawName, now);
  const abs = join(root, file.relativePath);
  if (existsSync(abs)) {
    throw new TypeError(`${file.relativePath} already exists`);
  }
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, file.content);
  return file.relativePath;
}
