// Derivation helpers (PAR-026) — partial/pick/omit/merge over contract
// sections and plain object shapes, nested (dot-path) derivation,
// opaque-schema rejection, and type-level inference.

import { describe, expect, expectTypeOf, test } from "bun:test";

import { toJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";

import { splitInput } from "../../pipeline/context";
import { defineContract } from "../define-contract";
import type { ContractInputOf } from "../define-contract";
import {
  merge,
  mergeOf,
  omit,
  omitOf,
  partial,
  partialOf,
  pick,
  pickOf,
} from "../index";

interface ValidationResult {
  value?: unknown;
  issues?: unknown[];
}

async function validate(
  schema: unknown,
  value: unknown
): Promise<ValidationResult> {
  const standard = (
    schema as { "~standard": { validate(v: unknown): unknown } }
  )["~standard"];
  return (await standard.validate(value)) as ValidationResult;
}

async function accepts(schema: unknown, value: unknown): Promise<boolean> {
  return (await validate(schema, value)).issues === undefined;
}

async function parsed(schema: unknown, value: unknown): Promise<unknown> {
  const result = await validate(schema, value);
  if (result.issues !== undefined) {
    throw new Error(
      `expected a valid value, got ${JSON.stringify(result.issues)}`
    );
  }
  return result.value;
}

const TodoView = v.object({ id: v.string(), title: v.string() });

const Base = defineContract({
  request: {
    body: v.object({
      title: v.pipe(v.string(), v.minLength(1)),
      secret: v.string(),
      profile: v.object({ name: v.string(), email: v.string() }),
    }),
    query: v.object({ page: v.optional(v.number()), q: v.string() }),
    params: v.object({ id: v.string() }),
  },
  response: { schema: TodoView, status: 201 },
});

const Opaque = {
  "~standard": {
    version: 1 as const,
    vendor: "zod",
    validate: (value: unknown) => ({ value }),
  },
};

describe("derivation on contracts", () => {
  test("partial makes body/query/params optional and keeps the contract shape", async () => {
    const derived = partial(Base);
    const parts = splitInput(derived.input);
    expect(parts.body).toBeDefined();
    expect(parts.query).toBeDefined();
    expect(parts.params).toBeDefined();
    expect(await accepts(parts.body, {})).toBe(true);
    expect(await accepts(parts.body, { title: "x" })).toBe(true);
    expect(await accepts(parts.body, { title: "" })).toBe(false);
    expect(await accepts(parts.params, {})).toBe(true);
    expect(await accepts(parts.query, {})).toBe(true);
    expect(derived.response).toBe(Base.response);
    expect(derived.output).toBe(Base.output);
  });

  test("partial with a section selection only derives that section", async () => {
    const derived = partial(Base, { sections: { params: true } });
    const parts = splitInput(derived.input);
    expect(await accepts(parts.params, {})).toBe(true);
    expect(await accepts(parts.body, {})).toBe(false);
  });

  test("partial with keys only makes those keys optional", async () => {
    const derived = partial(Base, { sections: { body: ["title"] } });
    const body = splitInput(derived.input).body;
    expect(
      await accepts(body, { secret: "s", profile: { name: "n", email: "e" } })
    ).toBe(true);
    expect(await accepts(body, {})).toBe(false);
  });

  test("partial derives the output only when one is given explicitly", async () => {
    const view = v.object({ id: v.string() });
    const derived = partial(Base, { output: view, status: 200 });
    expect(derived.output).toBe(view);
    expect(derived.response.status).toBe(200);
  });

  test("pick keeps only selected sections and keys", async () => {
    const derived = pick(Base, {
      body: ["title"],
      params: ["id"],
      query: ["q"],
    });
    const parts = splitInput(derived.input);
    expect(Object.keys(parts)).toEqual(["body", "query", "params"]);
    expect(await parsed(parts.body, { title: "t", secret: "s" })).toEqual({
      title: "t",
    });
    expect(await accepts(parts.body, {})).toBe(false);
    expect(await parsed(parts.params, { id: "1", extra: "x" })).toEqual({
      id: "1",
    });
    expect(await parsed(parts.query, { q: "x", page: 2 })).toEqual({ q: "x" });
  });

  test("pick rejects a section the contract does not declare", () => {
    expect(() => pick(Base, { headers: ["x"] })).toThrow(/headers/);
  });

  test("omit removes keys and whole sections", async () => {
    const derived = omit(Base, { body: ["secret"], query: true });
    const parts = splitInput(derived.input);
    const parsedBody = (await parsed(parts.body, {
      title: "t",
      secret: "s",
      profile: { name: "n", email: "e" },
    })) as Record<string, unknown>;
    expect(parsedBody).not.toHaveProperty("secret");
    expect(parts.query).toBeUndefined();
  });

  test("merge combines sections and takes the patch output", async () => {
    const patch = defineContract({
      request: {
        body: v.object({ extra: v.number() }),
        params: v.object({ tenant: v.string() }),
      },
      response: { schema: v.object({ ok: v.boolean() }) },
    });
    const derived = merge(Base, patch);
    const parts = splitInput(derived.input);
    expect(
      await parsed(parts.body, {
        title: "t",
        secret: "s",
        profile: { name: "n", email: "e" },
        extra: 2,
      })
    ).toEqual({
      title: "t",
      secret: "s",
      profile: { name: "n", email: "e" },
      extra: 2,
    });
    expect(await accepts(parts.params, { id: "1", tenant: "t" })).toBe(true);
    expect(derived.output).toBe(patch.output);
  });

  test("merge with a section patch keeps the base response", async () => {
    const derived = merge(Base, { query: v.object({ cursor: v.string() }) });
    const parts = splitInput(derived.input);
    expect(await accepts(parts.query, { cursor: "c", q: "x" })).toBe(true);
    expect(derived.response).toBe(Base.response);
  });

  test("derived contracts validate through input.entries", async () => {
    const derived = pick(Base, { body: ["title"] });
    const result = (await derived.input["~standard"].validate({
      body: { title: "t", secret: "s" },
    })) as { value?: { body?: unknown } };
    expect(result.value?.body).toEqual({ title: "t" });
  });

  test("derived valibot schemas keep JSON Schema output for OpenAPI", () => {
    const body = splitInput(pick(Base, { body: ["title"] }).input).body;
    const json = toJsonSchema(body as never) as {
      properties?: Record<string, unknown>;
    };
    expect(json.properties).toHaveProperty("title");
    expect(json.properties).not.toHaveProperty("secret");
  });
});

describe("nested (dot-path) derivation", () => {
  test("pick recurses into nested objects", async () => {
    const derived = pick(Base, { body: ["profile.email"] });
    const body = splitInput(derived.input).body;
    expect(await parsed(body, { profile: { email: "e", name: "n" } })).toEqual({
      profile: { email: "e" },
    });
  });

  test("omit recurses into nested objects", async () => {
    const derived = omit(Base, { body: ["profile.name"] });
    const body = splitInput(derived.input).body;
    expect(
      await parsed(body, {
        title: "t",
        secret: "s",
        profile: { email: "e", name: "n" },
      })
    ).toEqual({ title: "t", secret: "s", profile: { email: "e" } });
  });

  test("partial recurses into nested objects", async () => {
    const derived = partial(Base, { sections: { body: ["profile.email"] } });
    const body = splitInput(derived.input).body;
    expect(
      await accepts(body, { title: "t", secret: "s", profile: { name: "n" } })
    ).toBe(true);
    expect(await accepts(body, { title: "t", secret: "s", profile: {} })).toBe(
      false
    );
  });

  test("an unknown nested key is rejected", () => {
    expect(() => pick(Base, { body: ["profile.nope"] })).toThrow(/nope/);
  });
});

describe("plain shapes", () => {
  const Shape = { title: v.string(), count: v.number() };

  test("pick keeps selected fields and validates", async () => {
    const schema = pick(Shape, ["title"]);
    expect(await parsed(schema, { title: "t", count: 2 })).toEqual({
      title: "t",
    });
  });

  test("partial makes fields optional", async () => {
    const schema = partial(Shape);
    expect(await parsed(schema, {})).toEqual({});
    expect(await accepts(schema, { count: 2 })).toBe(true);
    expect(await accepts(schema, { count: "2" })).toBe(false);
  });

  test("omit drops fields", async () => {
    const schema = omit(Shape, ["count"]);
    expect(await parsed(schema, { title: "t", count: 2 })).toEqual({
      title: "t",
    });
  });

  test("merge combines shapes", async () => {
    const schema = merge(Shape, { extra: v.boolean() });
    expect(await parsed(schema, { title: "t", count: 1, extra: true })).toEqual(
      { title: "t", count: 1, extra: true }
    );
  });

  test("nested plain shape fields become structural objects", async () => {
    const schema = pick({ profile: { email: v.string(), name: v.string() } }, [
      "profile.email",
    ]);
    expect(
      await parsed(schema, { profile: { email: "e", name: "n" } })
    ).toEqual({ profile: { email: "e" } });
  });

  test("a REST-style structural descriptor is accepted", async () => {
    const schema = partial({ type: "object", entries: { title: v.string() } });
    expect(await accepts(schema, {})).toBe(true);
  });

  test("shape fields may be opaque Standard Schemas (never introspected)", async () => {
    const schema = partial({ custom: Opaque });
    expect(await accepts(schema, {})).toBe(true);
    expect(await parsed(schema, { custom: 1 })).toEqual({ custom: 1 });
  });

  test("the *Of aliases are the same helpers", () => {
    expect(partialOf).toBe(partial);
    expect(pickOf).toBe(pick);
    expect(omitOf).toBe(omit);
    expect(mergeOf).toBe(merge);
  });
});

describe("opaque schemas", () => {
  test("each helper names itself and the schema", () => {
    expect(() => pick(Opaque, ["a"])).toThrow(/pick\(\).*zod/);
    expect(() => omit(Opaque, ["a"])).toThrow(/omit\(\).*zod/);
    expect(() => partial(Opaque)).toThrow(/partial\(\).*zod/);
    expect(() => merge(Opaque, { title: v.string() })).toThrow(
      /merge\(\).*zod/
    );
    expect(() => pick(v.string(), ["a"])).toThrow(/pick\(\).*"string"/);
  });

  test("async valibot objects are rejected with a hint", () => {
    expect(() => partial(v.objectAsync({ title: v.string() }))).toThrow(
      /async schemas are not supported/
    );
  });

  test("contract sections reject opaque schemas", () => {
    const contract = defineContract({ request: { body: Opaque } });
    expect(() => partial(contract)).toThrow(/partial\(\).*zod/);
  });
});

describe("derivation types", () => {
  test("contract sections keep inference", () => {
    const picked = pick(Base, { body: ["title"], params: ["id"] });
    expectTypeOf<ContractInputOf<typeof picked>["body"]>().toEqualTypeOf<{
      title: string;
    }>();
    expectTypeOf<ContractInputOf<typeof picked>["params"]>().toEqualTypeOf<{
      id: string;
    }>();

    const partialized = partial(Base);
    expectTypeOf<ContractInputOf<typeof partialized>["body"]>().toEqualTypeOf<{
      title?: string;
      secret?: string;
      profile?: { name: string; email: string };
    }>();

    const omitted = omit(Base, { body: ["secret"] });
    expectTypeOf<ContractInputOf<typeof omitted>["body"]>().toEqualTypeOf<{
      title: string;
      profile: { name: string; email: string };
    }>();
  });

  test("nested and plain-shape derivations infer their output", () => {
    const nested = pick(Base, { body: ["profile.email"] });
    expectTypeOf<ContractInputOf<typeof nested>["body"]>().toEqualTypeOf<{
      profile: { email: string };
    }>();

    const shape = pick({ title: v.string(), count: v.number() }, ["title"]);
    type ShapeOutput = NonNullable<(typeof shape)["~types"]>["output"];
    expectTypeOf<ShapeOutput>().toEqualTypeOf<{ title: string }>();
  });
});
