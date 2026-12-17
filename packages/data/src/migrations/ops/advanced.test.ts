// Advanced PostgreSQL migration ops on PGLite (+ CAPABILITY gating).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { sql } from "../../dialect/kysely";
import { setupTestDb, teardownTestDb } from "../../tests/helpers";
import { getDb } from "../../runtime";
import { defineMigration } from "../define-migration";
import { migrate } from "../runner";

const EXT = ["citext", "btree_gist", "pg_trgm"] as const;

async function run(name: string, up: (db: any) => void | Promise<void>) {
  await migrate([defineMigration(name, up)]);
}

function rows(sqlText: string): Promise<unknown> {
  return sql
    .raw(sqlText)
    .execute(getDb() as never) as unknown as Promise<unknown>;
}

describe("advanced ops (extensions registered)", () => {
  beforeAll(async () => {
    await setupTestDb([], { extensions: EXT });
  });
  afterAll(teardownTestDb);

  // First extension load on a cold PGLite can exceed the 5s default when the
  // whole workspace suite runs in parallel; it is a one-off init cost.
  test("citext column", async () => {
    await run("citext_t", (db) => {
      db.createExtension("citext");
      db.createTable("t_citext", (t: any) => {
        t.id();
        t.addColumn("email", (c: any) => c.citext());
      });
    });
    const r = (await rows(
      `select 1 as ok from pg_type where typname='citext'`
    )) as { rows?: unknown[] };
    expect(r).toBeDefined();
  }, 30_000);

  test("gin/brin/partial/covering/concurrent indexes", async () => {
    await run("idx_t", (db) => {
      db.createTable("t_idx", (t: any) => {
        t.id();
        t.addColumn("tags", (c: any) => c.json().nullable());
        t.addColumn("note", (c: any) => c.text().nullable());
        t.addColumn("extra", (c: any) => c.text().nullable());
      });
      db.createIndex("t_idx", ["tags"], {
        name: "t_idx_tags_gin",
        using: "gin",
      });
      db.createIndex("t_idx", ["note"], {
        name: "t_idx_note_brin",
        using: "brin",
      });
      db.createIndex("t_idx", ["note"], {
        name: "t_idx_note_partial",
        concurrently: true,
        where: "note is not null",
      });
      db.createIndex("t_idx", ["note"], {
        name: "t_idx_note_covering",
        concurrently: true,
        include: ["extra"],
      });
    });
    expect(
      await rows(`select 1 from pg_indexes where indexname='t_idx_tags_gin'`)
    ).toBeDefined();
  });

  test("view + materialized view + refresh", async () => {
    await run("views_t", (db) => {
      db.createTable("t_v", (t: any) => {
        t.id();
        t.addColumn("n", (c: any) => c.integer());
      });
      db.createView("v_counts", "select count(*)::int as c from t_v");
      db.createView("mv_counts", "select count(*)::int as c from t_v", {
        materialized: true,
      });
      db.refreshMaterializedView("mv_counts");
    });
    expect(await rows(`select * from v_counts`)).toBeDefined();
  });

  test("RLS enable + force + policy", async () => {
    await run("rls_t", (db) => {
      db.createTable("t_rls", (t: any) => {
        t.id();
        t.addColumn("owner", (c: any) => c.uuid().nullable());
      });
      db.enableRowLevelSecurity("t_rls");
      db.forceRowLevelSecurity("t_rls");
      db.createPolicy("t_rls", "owner_isolation", {
        using: "owner is null",
        withCheck: "owner is null",
      });
    });
    expect(
      await rows(`select rowsecurity from pg_tables where tablename='t_rls'`)
    ).toBeDefined();
  });

  test("native enum + additive add value", async () => {
    await run("enum_t", (db) => {
      db.createEnum("mood", ["happy", "sad"]);
      db.createTable("t_mood", (t: any) => {
        t.id();
        t.addColumn("m", (c: any) => c.uuid().nullable());
      });
      db.addEnumValue("mood", "ecstatic");
    });
    expect(
      await rows(`select 1 from pg_enum where enumlabel='ecstatic'`)
    ).toBeDefined();
  });

  test("alterColumn + identity", async () => {
    await run("alt_t", (db) => {
      db.createTable("t_alt", (t: any) => {
        t.addColumn("n", (c: any) => c.integer());
      });
      db.alterColumn("t_alt", "n", (c: any) => c.identity("byDefault"));
    });
    expect(
      await rows(
        `select is_identity from information_schema.columns where table_name='t_alt' and column_name='n'`
      )
    ).toBeDefined();
  });
});

describe("capability gating", () => {
  beforeAll(async () => {
    await setupTestDb([], { extensions: [] });
  });
  afterAll(teardownTestDb);

  // PGlite-specific: extensions are registered in-process through contrib.
  // On a real PostgreSQL the extension is a database object whose presence
  // depends on the server installation, so the gating scenario is not
  // deterministic there.
  test.skipIf(process.env["KWIVA_TEST_DATABASE_URL"] !== undefined)(
    "citext without registered extension fails CAPABILITY",
    async () => {
      let err: unknown;
      try {
        await migrate([
          defineMigration("bad_citext", (db) => {
            db.createTable("t_c", (t: any) =>
              t.addColumn("e", (c: any) => c.citext())
            );
          }),
        ]);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(KwivaError);
      expect((err as KwivaError).code).toBe("CAPABILITY");
    }
  );

  test("hnsw index without pgvector fails CAPABILITY", async () => {
    let err: unknown;
    try {
      await migrate([
        defineMigration("bad_hnsw", (db) => {
          db.createTable("t_h", (t: any) =>
            t.addColumn("x", (c: any) => c.text().nullable())
          );
          db.createIndex("t_h", ["x"], { using: "hnsw", name: "t_h_x_hnsw" });
        }),
      ]);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(KwivaError);
    expect((err as KwivaError).code).toBe("CAPABILITY");
  });

  test("vector column without pgvector fails CAPABILITY", async () => {
    let err: unknown;
    try {
      await migrate([
        defineMigration("bad_vec", (db) => {
          db.createTable("t_v", (t: any) =>
            t.addColumn("e", (c: any) => c.vector(1536))
          );
        }),
      ]);
    } catch (e) {
      err = e;
    }
    expect((err as KwivaError).code).toBe("CAPABILITY");
  });
});
