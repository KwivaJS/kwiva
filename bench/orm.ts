// ORM baseline benchmark. Measures the data engine end to end on whichever
// engine is configured: in-memory PGlite by default, or a real PostgreSQL when
// KWIVA_TEST_DATABASE_URL is set.
//
//   bun bench/orm.ts
//   KWIVA_TEST_DATABASE_URL=postgres://user@host:5432/db bun bench/orm.ts
//   BENCH_OUT=orm-postgres.json bun bench/orm.ts
//
// This is an analysis artifact: it does not modify production source.

import { defineModel } from "../packages/data/src/model/define-model";
import { createInstance } from "../packages/data/src/model/instance";
import { resolveBinding } from "../packages/data/src/query/compiler";
import { compileSelect } from "../packages/data/src/query/grammars/pg";
import { scopedState } from "../packages/data/src/query/globals";
import { hydrateRow } from "../packages/data/src/query/hydrate";
import { modelOf, stateOf } from "../packages/data/src/query/state";
import type { QueryBuilder } from "../packages/data/src/query/builder";
import { getDb, transaction } from "../packages/data/src/runtime";
import {
  setupTestDb,
  teardownTestDb,
  truncateAll,
} from "../packages/data/src/tests/helpers";

const Author = defineModel((f) => ({
  id: f.id(),
  name: f.string(),
  books: f.hasMany("BenchBook"),
}));

const Book = defineModel((f) => ({
  id: f.id(),
  author: f.belongsTo("BenchAuthor").optional(),
  title: f.string(),
  views: f.integer().default(0),
  meta: f.json<Record<string, unknown>>().optional(),
}));

const MODELS = [
  { name: "BenchAuthor", model: Author },
  { name: "BenchBook", model: Book },
];

interface CaseResult {
  name: string;
  iterations: number;
  opsPerSec: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

const results: CaseResult[] = [];

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1)
  );
  return sorted[index] as number;
}

async function measure(
  name: string,
  iterations: number,
  fn: (iteration: number) => Promise<unknown>,
  warmup = Math.min(10, iterations)
): Promise<void> {
  const runs = Math.max(1, Number(process.env["BENCH_RUNS"] ?? 1));
  for (let i = 0; i < warmup; i++) await fn(i);
  const perRun: CaseResult[] = [];
  for (let run = 0; run < runs; run++) {
    const samples: number[] = [];
    const started = performance.now();
    for (let i = 0; i < iterations; i++) {
      const before = performance.now();
      await fn(i);
      samples.push(performance.now() - before);
    }
    const elapsed = performance.now() - started;
    samples.sort((a, b) => a - b);
    perRun.push({
      name,
      iterations,
      opsPerSec: (iterations / elapsed) * 1000,
      meanMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
      p50Ms: percentile(samples, 0.5),
      p95Ms: percentile(samples, 0.95),
      p99Ms: percentile(samples, 0.99),
    });
  }
  const median = (pick: (result: CaseResult) => number): number => {
    const sorted = perRun.map(pick).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  const result: CaseResult = {
    name,
    iterations,
    opsPerSec: median((r) => r.opsPerSec),
    meanMs: median((r) => r.meanMs),
    p50Ms: median((r) => r.p50Ms),
    p95Ms: median((r) => r.p95Ms),
    p99Ms: median((r) => r.p99Ms),
  };
  results.push(result);
  console.log(
    `${name.padEnd(26)} ${result.opsPerSec.toFixed(1).padStart(8)} ops/s  ` +
      `p50 ${result.p50Ms.toFixed(3)}ms  p95 ${result.p95Ms.toFixed(3)}ms  ` +
      `p99 ${result.p99Ms.toFixed(3)}ms`
  );
}

async function seedGraph(authors: number, perAuthor: number): Promise<void> {
  await truncateAll();
  for (let a = 0; a < authors; a++) {
    const author = await Author.create({ name: `author-${a}` });
    await Book.insert(
      Array.from({ length: perAuthor }, (_, n) => ({
        title: `book-${a}-${n}`,
        views: n * 10,
        authorId: (author as unknown as { id: string }).id,
        meta: { index: n },
      })) as never
    );
  }
}

/**
 * Split one read into its three costs: compile (Kysely), execute (driver +
 * database), hydrate (row → model instance). This is the evidence the
 * optimization decisions require.
 */
async function phases(
  name: string,
  make: () => QueryBuilder<any>
): Promise<void> {
  const qb = make();
  const bound = modelOf(qb);
  const binding = resolveBinding(bound);
  const state = scopedState(binding, stateOf(qb));
  const db = getDb();

  await measure(`${name} :: compile`, 300, async () => {
    compileSelect(db, binding, state).compile();
  });

  const compiled = compileSelect(db, binding, state).compile();
  await measure(`${name} :: execute`, 150, async () => {
    await db.executeQuery(compiled);
  });

  const { rows } = await db.executeQuery(compiled);
  const data = rows as Array<Record<string, unknown>>;
  await measure(`${name} :: hydrate`, 150, async () => {
    for (const row of data) {
      createInstance(bound, hydrateRow(binding, binding.kinds, row), true);
    }
  });
}

async function main(): Promise<void> {
  await setupTestDb(MODELS);
  const configured = process.env["KWIVA_TEST_DATABASE_URL"];
  const driver = configured === undefined ? "pglite" : "postgres";

  try {
    // --- writes -----------------------------------------------------------
    await truncateAll();
    await measure("create (single insert)", 100, async (n) => {
      await Book.create({ title: `c-${n}`, views: n });
    });

    const created = await Book.limit(100).get();
    const ids = created.map((row) => (row as unknown as { id: string }).id);
    await measure("find by id", 500, async (n) => {
      await Book.find(ids[n % ids.length] as string);
    });

    await seedGraph(5, 20);
    await measure("select 100 rows", 100, async () => {
      await Book.limit(100).get();
    });

    await measure("where filter", 200, async (n) => {
      await Book.where((f) => f.views, ">=", n % 50).get();
    });

    await phases(
      "phase select100",
      () => Book.limit(100) as unknown as QueryBuilder<any>
    );
    await phases(
      "phase where",
      () => Book.where((f) => f.views, ">=", 10) as unknown as QueryBuilder<any>
    );

    await measure("update (dirty)", 100, async (n) => {
      const row = await Book.find(ids[n % ids.length] as string);
      if (row !== null) {
        (row as unknown as { views: number }).views = n;
        await row.save();
      }
    });

    await measure("bulk insert 100", 10, async (n) => {
      await Book.insert(
        Array.from({ length: 100 }, (_, i) => ({
          title: `bulk-${n}-${i}`,
          views: i,
        })) as never
      );
    });

    // --- reads ------------------------------------------------------------
    await seedGraph(20, 5);
    await measure("eager load 20x5", 50, async () => {
      await Author.with("books").get();
    });

    await measure("whereHas count", 100, async () => {
      await Author.has("books").count();
    });

    await measure("paginate", 100, async (n) => {
      await Book.paginate((n % 3) + 1, 20);
    });

    await measure("window function", 100, async () => {
      await Book.selectWindow("row_number", {
        as: "rn",
        partitionBy: [(f) => f.authorId],
        orderBy: [{ field: (f) => f.views, dir: "desc" }],
      }).get();
    });

    // --- transactions -----------------------------------------------------
    await measure("transaction + nested savepoint", 50, async (n) => {
      await transaction(async () => {
        await Book.create({ title: `tx-${n}` });
        await transaction(async () => {
          await Book.create({ title: `tx-nested-${n}` });
        });
      });
    });

    const output = {
      generatedAt: new Date().toISOString(),
      driver,
      runs: Math.max(1, Number(process.env["BENCH_RUNS"] ?? 1)),
      bun: Bun.version,
      platform: `${process.platform}-${process.arch}`,
      results,
    };
    const outPath = `${import.meta.dir}/${process.env["BENCH_OUT"] ?? "orm-baseline.json"}`;
    await Bun.write(outPath, `${JSON.stringify(output, null, 2)}\n`);
    console.log(`\nwrote ${outPath}`);
  } finally {
    await teardownTestDb();
  }
}

await main();
