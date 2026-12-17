// Drift rendering — DDL operations → `defineMigration` file source.
//
// Emits model-derived ops (`createTableForModel`, `addColumnForModel`,
// `rewriteCheck`, `searchable`) plus explicit ops for drift the model cannot
// describe (dropped columns, altered types, stray indexes/FKs, pivots). A
// generated migration is a snapshot: it is immutable once applied and reads
// model IR at apply time, so apply it before changing the model, or pin it to
// explicit ops by hand.
//
// Names are unique (UTC timestamp + in-process sequence), never a constant.
// A `down` is emitted for every reversible op, in reverse order; a migration
// containing an irreversible op omits `down` and says why.

import { irreversibleReason, renderDown, renderUp } from "./diff-ops";
import type { DdlOp, GeneratedModelRef } from "./diff-ops";

export type { DdlOp, GeneratedModelRef } from "./diff-ops";

let sequence = 0;

/** Unique, sortable migration name: UTC timestamp + process sequence. */
export function nextMigrationName(
  now: Date = new Date(),
  taken: Iterable<string> = []
): string {
  const pad = (value: number, width = 2): string =>
    String(value).padStart(width, "0");
  const stamp =
    `${now.getUTCFullYear()}_${pad(now.getUTCMonth() + 1)}_${pad(now.getUTCDate())}` +
    `_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}` +
    `${pad(now.getUTCMilliseconds(), 3)}`;
  const used = new Set(taken);
  let name: string;
  do {
    name = `${stamp}_${pad(sequence++, 4)}`;
  } while (used.has(name));
  return name;
}

export function checkMatches(definition: string, values: string[]): boolean {
  return values.every((v) => definition.includes(`'${v}'`));
}

/** Values inside a `CHECK (col IN ('a', 'b'))` definition, when parseable. */
export function checkValues(definition: string): string[] | undefined {
  const inList = /IN\s*\(([^)]*)\)/i.exec(definition);
  const anyList = /=\s*ANY\s*\(\s*ARRAY\s*\[([^\]]*)\]/i.exec(definition);
  const text = inList?.[1] ?? anyList?.[1];
  if (text === undefined) return undefined;
  const values: string[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i] as string;
    if (char === "'") {
      let value = "";
      i += 1;
      let closed = false;
      while (i < text.length) {
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        value += text[i];
        i += 1;
      }
      if (!closed) return undefined;
      values.push(value);
      // Skip a cast suffix (`::text`) up to the next separator.
      while (i < text.length && text[i] !== ",") i += 1;
      if (text[i] === ",") i += 1;
    } else if (char === "," || /\s/.test(char)) {
      i += 1;
    } else {
      return undefined;
    }
  }
  return values.length > 0 ? values : undefined;
}

export interface RenderOptions {
  /** Explicit migration name; defaults to `nextMigrationName`. */
  name?: string;
  /** Existing names to avoid when generating one. */
  taken?: Iterable<string>;
}

export function renderMigration(
  operations: DdlOp[],
  models: GeneratedModelRef[],
  options: RenderOptions = {}
): string {
  const name = options.name ?? nextMigrationName(new Date(), options.taken);
  const byTable = new Map(models.map((m) => [m.table, m]));
  const lines: string[] = [
    "// Generated migration — model-derived ops resolve model IR at apply time.",
    "// This file is immutable once applied; do not rely on later model edits.",
  ];
  const irreversible = operations
    .map((op) => irreversibleReason(op))
    .filter((reason): reason is string => reason !== undefined);
  if (irreversible.length > 0)
    lines.push(`// irreversible: ${irreversible.join("; ")}`);
  lines.push(`export default defineMigration('${name}', (db) => {`);
  if (operations.length === 0) lines.push("  // no drift");
  for (const op of operations) lines.push(...renderUp(op, byTable));
  const downs = [...operations].reverse().map((op) => renderDown(op, byTable));
  const hasDown =
    irreversible.length === 0 && downs.every((lines) => lines !== undefined);
  if (hasDown) {
    lines.push("}, (db) => {");
    if (operations.length === 0) lines.push("  // nothing to undo");
    for (const down of downs) lines.push(...(down ?? []));
  }
  lines.push("})");
  return lines.join("\n");
}
