// Built-in probes: the cache check round-trips against the default memory
// driver; the database check is a unit (its handle is installed at boot).

import { describe, expect, test } from "bun:test";

import { cacheCheck, databaseCheck } from "./builtin";
import { runHealthChecks } from "./run-health-checks";

describe("built-in checks", () => {
  test("cacheCheck round-trips a probe key", async () => {
    const report = await runHealthChecks(
      { cache: cacheCheck() },
      { timeoutMs: 2_000 }
    );
    expect(report.checks["cache"]?.ok).toBe(true);
    expect(report.status).toBe("ok");
  });

  test("databaseCheck is a health-check unit", () => {
    expect(databaseCheck().kind).toBe("health-check");
  });
});
