// Raw-SQL helpers shared by the advanced migration ops.
//
// These emit SQL the Kysely schema builder does not model (extensions, views,
// RLS policies, concurrent indexes, `USING`/`INCLUDE` clauses). Identifiers are
// always quoted; developer-supplied expressions are passed through verbatim.

import { sql } from "../../dialect/kysely";
import type { AnyDb } from "../runner";

// The schema builder stays opaque to the framework surface.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Schema = any;

/** Quote a SQL identifier (`"name"`). */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Quote a list of identifiers. */
export function identList(names: string[]): string {
  return names.map(quoteIdent).join(", ");
}

/** Quote a SQL string literal (`'text'`). */
export function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Execute one raw statement against a database handle. */
export async function exec(db: AnyDb, text: string): Promise<void> {
  await sql.raw(text).execute(db);
}
