# Validation API

> Standard Schema as the only validation contract.

## 1. Contract

```ts
interface StandardSchema<V, O = V> {
  "~standard": {
    version: 1;
    vendor: string;
    validate(value: unknown): Result<O> | Promise<Result<O>>;
    types?: { input: V; output: O };
  };
}
```

Valibot is the default engine, sealed in `@kwivajs/http` and re-exported as `v`.
Zod, ArkType, Effect Schema and any other Standard Schema work without an adapter.

## 2. Route sections

```ts
api.post("/posts", {
  input: {
    body: v.object({ title: v.pipe(v.string(), v.minLength(1)) }),
    query: v.object({ draft: v.optional(v.boolean(), false) }),
    params: v.object({ id: v.string() }),
    headers: v.object({ "x-tenant": v.string() }),
    cookie: v.object({ theme: v.optional(v.picklist(["light", "dark"])) }),
  },
  handler: (ctx) => {
    ctx.input.body.title; // string
  },
});
```

- Sections are split once at registration.
- Validation order is fixed: body → query → params → headers → cookie.
- The first failure throws `VALIDATION` with dotted field paths.
- Raw values remain available as `ctx.body/query/params`; validated values are
  `ctx.input.*`.

## 3. Output schemas

```ts
api.get("/posts/:id", { output: PostResource, handler: show });
```

- The handler's return is checked in development and on contract routes.
- Production policy is a budget decision (`06-performance/performance-budgets.md`):
  default off, opt-in per route.

## 4. Reuse and composition

```ts
export const PostParams = v.object({ id: v.pipe(v.string(), v.uuid()) });
export const CreatePost = v.object({ title: v.string(), body: v.string() });
export const PostResource = v.object({ id: v.string(), title: v.string() });
```

Schemas are plain values: export them, compose them, derive them
(`v.omit`, `v.pick`, `v.partial`).

## 5. Prepare and transform

Input normalization before validation belongs in the contract's `prepare`:

```ts
defineContract({
  request: {
    body: CreatePost,
    prepare: (raw) => ({ ...raw, body: coerceForm(raw.body) }),
  },
});
```

After validation, `transform` shapes the response, not the input. Keep one
direction per hook.

## 6. Files and multipart

```ts
input: {
  body: v.object({ avatar: v.instance(File) });
}
```

File size/type checks are schema rules; the server's `maxRequestBodySize` is the
hard limit.

## 7. Async validation

Async schemas (e.g. uniqueness checks) are supported because `~standard.validate`
may return a promise, but they are discouraged in the hot path; prefer a service
check with a proper error code.

## 8. OpenAPI

Schemas are converted to JSON Schema at boot for OpenAPI generation. The
conversion belongs to the HTTP package (`@valibot/to-json-schema` for Valibot),
and unsupported constructs are documented rather than silently dropped.

## 9. Rules

- No custom validation engine.
- No schema DSL of our own.
- No validation middleware per route: validation is a compiled phase.
- No silent coercion; defaults are declared in the schema.
- Errors are field-keyed, never "string thrown".

## 10. Evaluation

| Criterion        | Assessment                                        |
| ---------------- | ------------------------------------------------- |
| Interoperability | any Standard Schema                               |
| Inference        | input/output types flow to handler and client     |
| Performance      | split at boot, validate once per declared section |
| Ergonomics       | familiar Valibot syntax, no wrapper               |
| Extensibility    | custom schemas implement the standard             |
