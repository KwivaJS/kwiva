import { describe, expect, test } from "bun:test";

import { createActionRunner } from "./index";

describe("action runner", () => {
  test("replays are idempotent", async () => {
    let calls = 0;
    const runner = createActionRunner({
      noop: () => {
        calls += 1;
        return calls;
      },
    });
    const request = {
      action: "noop",
      actor: "u1",
      input: null,
      idempotencyKey: "k1",
    };
    expect(await runner.run(request)).toEqual({ ok: true, value: 1 });
    expect(await runner.run(request)).toEqual({ ok: true, value: undefined });
    expect(calls).toBe(1);
  });
  test("rechecks ability at execution", async () => {
    const runner = createActionRunner({ noop: () => 1 }, () => false);
    expect(
      await runner.run({
        action: "noop",
        actor: "u1",
        input: null,
        ability: "panel.action",
      })
    ).toEqual({ ok: false, error: "FORBIDDEN" });
  });
});
