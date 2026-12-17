// pgvector migration ops (ADR-0144). PGLite 0.6 bundles no vector contrib,
// so the executable path is gated on a real Postgres via KWIVA_TEST_DATABASE_URL;
// capability failures and the operator-class mapping run everywhere.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { setupTestDb, teardownTestDb } from "../../tests/helpers";
import { defineMigration } from "../define-migration";
import { migrate } from "../runner";
import { indexCapability } from "./indexes";
import { VECTOR_OPCLASS } from "./vector";

async function migrateError(
  run: () => Promise<unknown>
): Promise<KwivaError | undefined> {
  try {
    await run();
  } catch (error) {
    return error as KwivaError;
  }
  return undefined;
}

describe("pgvector migration capability (PGLite)", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  afterAll(teardownTestDb);

  test("hnsw/ivfflat and vector operator classes require the extension", () => {
    expect(indexCapability({ using: "hnsw" })).toEqual({
      minMajor: 9,
      extensions: ["vector"],
    });
    expect(indexCapability({ using: "ivfflat" })).toEqual({
      minMajor: 9,
      extensions: ["vector"],
    });
    expect(indexCapability({ opclass: "vector_l2_ops" })).toEqual({
      minMajor: 9,
      extensions: ["vector"],
    });
    expect(VECTOR_OPCLASS).toEqual({
      cosine: "vector_cosine_ops",
      l2: "vector_l2_ops",
      ip: "vector_ip_ops",
    });
  });

  test("vectorIndex without pgvector fails CAPABILITY", async () => {
    const error = await migrateError(() =>
      migrate([
        defineMigration("bad_vector_index", (db) => {
          db.createTable("t_vec_idx", (t) =>
            t.addColumn("e", (c) => c.text().nullable())
          );
          db.vectorIndex("t_vec_idx", "e", { metric: "cosine" });
        }),
      ])
    );
    expect(error).toBeInstanceOf(KwivaError);
    expect(error?.code).toBe("CAPABILITY");
  });

  test("extension('vector') without pgvector fails CAPABILITY", async () => {
    const error = await migrateError(() =>
      migrate([
        defineMigration("bad_vector_extension", (db) => {
          db.extension("vector");
        }),
      ])
    );
    expect(error).toBeInstanceOf(KwivaError);
    expect(error?.code).toBe("CAPABILITY");
  });
});
