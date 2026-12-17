import { describe, expect, test } from "bun:test";

import { panelRestAccess } from "./rest-access";

const model = { name: "Post" };
const ctx = { actor: "u1" };

function contributor(units: readonly object[]) {
  return panelRestAccess(units);
}

describe("panelRestAccess", () => {
  test("a model without a Panel resource is untouched", async () => {
    const access = await contributor([])({
      model,
      ctx,
      access: { actor: "u1" },
    });
    expect(access).toEqual({});
  });

  test("field abilities become a fail-closed field policy", async () => {
    const access = await contributor([
      {
        kind: "panel.resource",
        label: "Posts",
        ability: "posts",
        model,
        fields: {
          secret: { read: "posts.secret.read", write: "posts.secret.write" },
          locked: { write: "posts.locked.write" },
        },
      },
    ])({
      model,
      ctx,
      access: { actor: "u1", can: (ability) => ability.endsWith(".write") },
    });
    expect(access.fieldPolicy?.can("read", "secret")).toBe(false);
    expect(access.fieldPolicy?.can("write", "secret")).toBe(true);
    expect(access.fieldPolicy?.can("read", "locked")).toBe(true);
    expect(access.fieldPolicy?.can("write", "locked")).toBe(true);
    expect(access.fieldPolicy?.can("read", "title")).toBe(true);
  });

  test("an async ability check denies rather than leaking", async () => {
    const access = await contributor([
      {
        kind: "panel.resource",
        label: "Posts",
        model,
        fields: { secret: { read: "posts.secret.read" } },
      },
    ])({
      model,
      ctx,
      access: { actor: "u1", can: async () => true },
    });
    expect(access.fieldPolicy?.can("read", "secret")).toBe(false);
  });

  test("scope and authorizeRow receive the request context", async () => {
    const access = await contributor([
      {
        kind: "panel.resource",
        label: "Posts",
        model,
        scope: (query: unknown, context: unknown) => ({
          query,
          actor: (context as { actor: string }).actor,
        }),
        authorizeRow: (row: unknown, context: unknown) =>
          (row as { owner: string }).owner ===
          (context as { actor: string }).actor,
      },
    ])({ model, ctx, access: { actor: "u1" } });
    expect(access.scope?.("q")).toEqual({ query: "q", actor: "u1" });
    expect(access.authorizeRow?.({ owner: "u1" })).toBe(true);
    expect(access.authorizeRow?.({ owner: "u2" })).toBe(false);
  });
});
