// defineSeeder — idempotent data population (10-database.md#seeders).
//
// Seeders upsert by a stable key, so re-running never duplicates data.
// `seed()` runs registered seeders in order (`kwiva seed` runs everything;
// `kwiva seed <name>` runs one).

import { db } from "../dialect/db";

export interface SeederContext {
  db: typeof db;
}

export interface Seeder {
  handler: (ctx: SeederContext) => void | Promise<void>;
}

/** Define an idempotent seeder (const name is the identity). */
export function defineSeeder(
  handler: (ctx: SeederContext) => void | Promise<void>
): Seeder {
  return { handler };
}

export interface SeederEntry {
  name: string;
  seeder: Seeder;
}

/** Run seeders in order, optionally filtered to one name. */
export async function seed(
  entries: SeederEntry[],
  only?: string
): Promise<void> {
  const targets =
    only !== undefined ? entries.filter((e) => e.name === only) : entries;
  if (only !== undefined && targets.length === 0)
    throw new Error(`unknown seeder "${only}"`);
  for (const entry of targets) {
    await entry.seeder.handler({ db });
  }
}
