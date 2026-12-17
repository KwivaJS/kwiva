// Bun SQL driver conformance without a server: an injected fake SQL client
// records the statements the driver sends. Covers the Kysely Driver contract
// gaps found in the audit: savepoints, the real COMMIT outcome, `$n` binding,
// affected-row counts and connection release.

import { describe, expect, test } from "bun:test";

import type { SQL } from "bun";
import { AbortedTransactionError, Kysely, sql } from "kysely";

import { createBunSqlDialect } from "./bun-sql";

type Db = Record<string, { id: number; value: number }>;

interface Recorded {
  text: string;
  params: readonly unknown[];
}

interface FakeExtras {
  command?: string;
  count?: number;
}

function rows<R>(values: R[], extras: FakeExtras = {}): R[] & FakeExtras {
  return Object.assign([...values], extras);
}

function fakeClient(
  respond: (text: string, params: readonly unknown[]) => unknown = () =>
    rows([])
): {
  client: SQL;
  recorded: Recorded[];
  released: () => number;
} {
  const recorded: Recorded[] = [];
  let releases = 0;
  const client = {
    reserve: async () => ({
      unsafe: async (text: string, params: readonly unknown[]) => {
        recorded.push({ text, params });
        return respond(text, params);
      },
      release: async () => {
        releases += 1;
      },
    }),
    close: async () => undefined,
  };
  return {
    client: client as unknown as SQL,
    recorded,
    released: () => releases,
  };
}

function databaseWith(client: SQL): Kysely<Db> {
  return new Kysely<Db>({ dialect: createBunSqlDialect({ client }) });
}

describe("Bun SQL driver", () => {
  test("implements savepoints for nested transactions", async () => {
    const { client, recorded, released } = fakeClient();
    const db = databaseWith(client);

    const trx = await db.startTransaction().execute();
    const savepoint = await trx.savepoint("sp_1").execute();
    await savepoint.releaseSavepoint("sp_1").execute();
    await trx.commit().execute();

    expect(recorded.map((r) => r.text)).toEqual([
      "begin",
      'savepoint "sp_1"',
      'release "sp_1"',
      "commit",
    ]);
    expect(released()).toBe(1);
    await db.destroy();
  });

  test("rolls back to a savepoint and escapes the identifier", async () => {
    const { client, recorded } = fakeClient();
    const db = databaseWith(client);

    const trx = await db.startTransaction().execute();
    const savepoint = await trx.savepoint('a"b').execute();
    await savepoint.rollbackToSavepoint('a"b').execute();
    await trx.rollback().execute();

    expect(recorded.map((r) => r.text)).toEqual([
      "begin",
      'savepoint "a""b"',
      'rollback to "a""b"',
      "rollback",
    ]);
    await db.destroy();
  });

  test("throws AbortedTransactionError when PostgreSQL rolled back", async () => {
    const { client } = fakeClient((text) =>
      text === "commit" ? rows([], { command: "ROLLBACK" }) : rows([])
    );
    const db = databaseWith(client);

    const trx = await db.startTransaction().execute();
    await expect(trx.commit().execute()).rejects.toBeInstanceOf(
      AbortedTransactionError
    );
    await db.destroy();
  });

  test("reports affected rows for insert", async () => {
    const { client } = fakeClient(() =>
      rows([{ id: 1, value: 2 }], { command: "INSERT", count: 3 })
    );
    const db = databaseWith(client);

    const result = await db
      .insertInto("t")
      .values({ id: 1, value: 2 })
      .executeTakeFirst();

    expect(result.numInsertedOrUpdatedRows).toBe(3n);
    await db.destroy();
  });

  test("passes Kysely parameters to Bun as $n bindings", async () => {
    const { client, recorded } = fakeClient();
    const db = databaseWith(client);

    await sql`select * from t where id = ${7}`.execute(db);

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.text).toBe("select * from t where id = $1");
    expect(recorded[0]?.params).toEqual([7]);
    await db.destroy();
  });

  test("cancels the active query through the abort strategy", async () => {
    let cancelled = false;
    let settle: (rows: unknown[]) => void = () => undefined;
    const client = {
      reserve: async () => ({
        unsafe: () => {
          const query = new Promise<unknown[]>((resolve) => {
            settle = resolve;
          }) as Promise<unknown[]> & { cancel(): void };
          query.cancel = () => {
            cancelled = true;
            settle([]);
          };
          return query;
        },
        release: async () => undefined,
      }),
      close: async () => undefined,
    } as unknown as SQL;
    const db = databaseWith(client);
    const controller = new AbortController();

    const pending = db.selectFrom("t").selectAll().execute({
      signal: controller.signal,
      inflightQueryAbortStrategy: "cancel query",
    });
    await Bun.sleep(5);
    controller.abort(new Error("stop"));

    await expect(pending).rejects.toThrow();
    expect(cancelled).toBe(true);
    await db.destroy();
  });

  test("runs onCreateConnection once per backend connection", async () => {
    const pids = [42, 42, 43];
    let next = 0;
    const { client } = fakeClient((text) => {
      if (text.startsWith("select pg_backend_pid")) {
        const pid = pids[Math.min(next, pids.length - 1)];
        next += 1;
        return rows([{ pid }]);
      }
      return rows([]);
    });
    let created = 0;
    const db = new Kysely<Db>({
      dialect: createBunSqlDialect({
        client,
        onCreateConnection: () => {
          created += 1;
        },
      }),
    });

    await sql`select 1`.execute(db);
    await sql`select 1`.execute(db);
    await sql`select 1`.execute(db);

    expect(created).toBe(2);
    await db.destroy();
  });

  test("closes an injected client only when it owns it", async () => {
    let closed = 0;
    const base = fakeClient();
    const client = {
      ...(base.client as unknown as Record<string, unknown>),
      close: async () => {
        closed += 1;
      },
    } as unknown as SQL;

    const borrowed = databaseWith(client);
    await sql`select 1`.execute(borrowed);
    await borrowed.destroy();
    expect(closed).toBe(0);

    const owned = new Kysely<Db>({
      dialect: createBunSqlDialect({ client, ownsClient: true }),
    });
    await sql`select 1`.execute(owned);
    await owned.destroy();
    expect(closed).toBe(1);
  });
});
