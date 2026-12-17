// Engine-free Standard Schema shapes for auto-REST routes. The objects are
// structurally valibot-compatible so the CLI can introspect them without any
// validator dependency leaking into `@kwivajs/data`.

export interface StructuralSchema {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: "valibot";
    validate(value: unknown): unknown;
  };
  readonly type: string;
  readonly [key: string]: unknown;
}

function schema(
  type: string,
  extra: Record<string, unknown> = {}
): StructuralSchema {
  return {
    "~standard": {
      version: 1,
      vendor: "valibot",
      validate: (value: unknown) => value,
    },
    type,
    ...extra,
  };
}

const STRING = schema("string");
const NUMBER = schema("number");
const BOOLEAN = schema("boolean");

/** Shared query schema for model list routes. */
export const restListQuerySchema = schema("object", {
  entries: {
    page: schema("optional", { wrapped: NUMBER }),
    perPage: schema("optional", { wrapped: NUMBER }),
    q: schema("optional", { wrapped: STRING }),
    sort: schema("optional", { wrapped: STRING }),
    fields: schema("optional", { wrapped: STRING }),
    include: schema("optional", { wrapped: STRING }),
    meta: schema("optional", { wrapped: BOOLEAN }),
    withTrashed: schema("optional", { wrapped: BOOLEAN }),
    onlyTrashed: schema("optional", { wrapped: BOOLEAN }),
  },
});

/** Array response schema; rows stay opaque at the generated type boundary. */
export const restListOutputSchema = schema("array", {
  item: schema("unknown"),
});

const PARAMS = schema("object", { entries: { id: STRING } });
const CREATE_BODY = schema("object", { entries: {} });
const UPDATE_BODY = schema("object", { entries: {} });

export const restSchemas = {
  list: { input: { query: restListQuerySchema }, output: restListOutputSchema },
  get: { input: { params: PARAMS }, output: schema("unknown") },
  create: { input: { body: CREATE_BODY }, output: schema("unknown") },
  update: {
    input: { params: PARAMS, body: UPDATE_BODY },
    output: schema("unknown"),
  },
  remove: { input: { params: PARAMS }, output: schema("null") },
} as const;
