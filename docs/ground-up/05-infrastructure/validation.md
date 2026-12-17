# Validation (runtime integration)

> How schemas reach the runtime. The developer API is in `04-public-api/validation-api.md`;
> this document covers the implementation.

## 1. Seam

`~standard` is the only interface. `@kwivajs/core` provides:

```ts
function validateStandard(schema, value): StandardResult; // sync or async
function parseWithSchema(schema, value): unknown; // throws SchemaError
function issuesToFields(issues): Record<string, string[]>;
```

`@kwivajs/http` seals Valibot and re-exports it as `v`; no app code imports
`valibot` directly.

## 2. Compilation and caching

At route registration:

1. `splitInput` reads the schema sections (`entries`, `shape`, or a plain section object).
2. Each section is stored on the compiled route.
3. JSON Schema conversion for OpenAPI happens once (`@valibot/to-json-schema` for Valibot; other vendors via their own converter or a documented fallback).

At request time: `~standard.validate` is called once per declared section. The
framework does not interpret schemas or cache per-request results.

## 3. Error formatting

Issues are folded into dotted-path field maps:

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "Invalid input",
    "fields": { "body.title": ["Too short"], "query.page": ["Expected number"] }
  }
}
```

Section keys prefix paths so the client can bind form errors.

## 4. Prepare vs validate vs transform

| Stage               | Direction         | Purpose                                   |
| ------------------- | ----------------- | ----------------------------------------- |
| `prepare(raw)`      | before validation | normalize the raw request (form → object) |
| validate            | input             | enforce and parse                         |
| handler             | business          | use typed input                           |
| `transform(result)` | after handler     | shape the response                        |
| output validate     | after transform   | dev/contract check                        |

One responsibility per stage; no double validation routes.

## 5. OpenAPI

Schemas are the documentation source: route `input`/`output` become request and
response components. Model IR contributes model schemas. Unsupported constructs are listed explicitly in the generated spec, never silently dropped.

## 6. Performance

- Split once, not per request.
- Validate only declared sections.
- Avoid cloning input objects; parse returns the typed value.
- Async validation is supported but flagged in `route:list` as a hot-path risk.
- Output validation is off in production by default.

## 7. Testing

- Unit tests per adapter (Valibot, Zod) against the same contract.
- Error-shape tests.
- Type tests: `ctx.input.body` is the schema output type.
- Property tests for edge inputs (empty, wrong type, extra keys) where cheap.

## 8. Rules

- No custom validator.
- No schema DSL.
- No `any` in public schema positions.
- No silent coercion.
- One error shape.
