// Transaction retry policy: only the root retries, only for 40001/40P01, and
// a failed attempt's hooks never reach the attempt that commits.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import {
  KwivaError,
  onTransactionCommit,
  onTransactionRollback,
} from "@kwivajs/core";

import { defineModel } from "../model/define-model";
import { setupTestDb, teardownTestDb, truncateAll } from "../tests/helpers";
import { db } from "./db";
import { transaction } from "./transaction";

const TxThing = defineModel((f) => ({ id: f.id(), name: f.string() }));

/** A driver-shaped error carrying a Postgres SQLSTATE. */
function pgError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

const fast = {
  retries: 1,
  backoff: { baseMs: 0, jitter: false },
} as const;

describe("transaction retries", () => {
  beforeAll(async () => {
    await setupTestDb([{ name: "TxThing", model: TxThing }]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("retries a deadlock and commits only the successful attempt", async () => {
    let attempts = 0;
    const committed: string[] = [];
    const rolledBack: string[] = [];

    const result = await transaction(async () => {
      attempts += 1;
      const attempt = attempts;
      onTransactionCommit(() => {
        committed.push(`commit-${attempt}`);
      });
      onTransactionRollback(() => {
        rolledBack.push(`rollback-${attempt}`);
      });
      await TxThing.create({ name: `row-${attempt}` } as never);
      if (attempt === 1) throw pgError("40P01", "deadlock detected");
      return attempt;
    }, fast);

    expect(result).toBe(2);
    expect(attempts).toBe(2);
    // Attempt 1 committed nothing: its commit hook was discarded and only
    // its rollback hook ran. Attempt 2 committed exactly once.
    expect(committed).toEqual(["commit-2"]);
    expect(rolledBack).toEqual(["rollback-1"]);
    expect(await TxThing.count()).toBe(1);
    expect(await TxThing.where((f) => f.name, "row-1").count()).toBe(0);
  });

  test("retries a serialization failure wrapped in a cause chain", async () => {
    let attempts = 0;
    await transaction(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("kysely wrapper", {
          cause: pgError("40001", "serialization failure"),
        });
      }
    }, fast);
    expect(attempts).toBe(2);
  });

  test("does not retry application errors", async () => {
    let attempts = 0;
    const boom = new Error("boom");
    const error = await transaction(
      async () => {
        attempts += 1;
        throw boom;
      },
      { retries: 3, backoff: { baseMs: 0 } }
    ).catch((caught: unknown) => caught);

    expect(error).toBe(boom);
    expect(attempts).toBe(1);
  });

  test("a nested savepoint never retries", async () => {
    let innerAttempts = 0;
    await transaction(async () => {
      const inner = await transaction(
        async () => {
          innerAttempts += 1;
          throw pgError("40P01", "deadlock");
        },
        { retries: 3, backoff: { baseMs: 0 } }
      ).catch((caught: unknown) => caught);
      expect(inner).toBeInstanceOf(KwivaError);
      await TxThing.create({ name: "outer-survives" } as never);
    });

    expect(innerAttempts).toBe(1);
    expect(await TxThing.where((f) => f.name, "outer-survives").count()).toBe(
      1
    );
  });

  test("retry exhaustion surfaces the last error", async () => {
    let attempts = 0;
    const error = await transaction(
      async () => {
        attempts += 1;
        throw pgError("40001", `serialization ${attempts}`);
      },
      { retries: 2, backoff: { baseMs: 0 } }
    ).catch((caught: unknown) => caught);

    expect(attempts).toBe(3);
    expect(error).toBeInstanceOf(KwivaError);
    expect((error as KwivaError).code).toBe("CONFLICT");
    expect((error as { cause?: Error }).cause?.message).toBe("serialization 3");
  });

  test("db.transaction forwards the retry options", async () => {
    let attempts = 0;
    await db.transaction(async () => {
      attempts += 1;
      if (attempts === 1) throw pgError("40P01", "deadlock");
    }, fast);
    expect(attempts).toBe(2);
  });
});
