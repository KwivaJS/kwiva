# 14 — Validation, request handling and response architecture

**Spec baseline:** [`docs/framework/11-server.md`](../../docs/framework/11-server.md),
[`ADR-0015`](../../docs/framework/adr/ADR-0015-definecontract-factory.md),
[`ADR-0020`](../../docs/framework/adr/ADR-0020-search-postgres-fts.md) (model IR search additions)

## Validation pipeline

Kwiva uses **Standard Schema** rather than a validator dependency in core:
`defineController` declares a minimal `StandardSchema` interface
(`controller/define-controller.ts:15-22`), and `core/src/standard-schema.ts`
provides shared helpers (R1.6 dedup target). Valibot is sealed in `@kwivajs/http`
(`engine-imports.test.ts` owner map), Zod shapes are duck-typed via `.shape`,
and the CLI introspector supports standard/zod/valibot shapes.

Request sections are exactly `body`, `query`, `params`, `headers`, `cookie`
(`SECTION_KEYS`, `pipeline/context.ts:115-122`). `splitInput` extracts them from
a schema's `.entries` (Valibot) or `.shape` (Zod) (`:190-220`).

`validateInput` (`pipeline/input.ts:28-76`):

1. calls `splitInput(route.input)` on **every request**;
2. uses `prepare` overrides when a contract declares them;
3. calls `parsePart` per declared section (`:79-101`), which invokes
   `schema["~standard"].validate(value)` and throws `KwivaError("VALIDATION")`
   with `fields: issuesToFields(...)`;
4. normalizes `undefined` body to `null`.

`resolveBody` (`:103-116`) parses JSON only when Elysia has not populated
`body` and the content-type includes `application/json`; parse failures degrade
to `undefined` rather than a 400 — a deliberate but undocumented behavior.

## Assessment

**Strengths**

- One validation authority (Kwiva pipeline); Elysia is told not to validate
  (`server/mount.ts:93-95`) so there is no double-validation.
- Engine-neutral Standard Schema surface; adapter-free core.
- Predictable error contract with `fields` mapping.
- Output validation is opt-in via `route.output` and contract `transform`
  (`before-handle.ts:202-213`).
- OpenAPI is generated from route `detail` metadata (`server/openapi.ts`),
  with field→JSON-schema lookup table (R1.2 dedup).

**Weaknesses**

- `splitInput` is repeated per request (H-3). Precompute at boot.
- Zod support is implicit duck-typing, not a declared integration; docs should
  say "Standard Schema (Valibot and Zod shapes supported)".
- No response serialization fast path: `Response.json` per object response,
  plus `applyHeaders` clones when headers staged.
- `content-type` handling for non-JSON responses is manual through `ctx.text`;
  no `ctx.html` helper despite `core/src/html.ts` existing for escaping.
- `ctx.query` is typed `Record<string,string>` while `HttpInput.query` is
  `Record<string,unknown>` — schema-parsed query values may be numbers/arrays
  but the context type does not reflect it ([08](08-typescript-type-system.md)).
- Invalid JSON body silently becomes `undefined` rather than a validation
  error — surprising for API consumers.

## Response semantics

| Helper                          | Implementation                                  | Notes                                                        |
| ------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `ctx.json(data, init)`          | `Response.json(data, init)`                     | Fast path; no staged headers                                 |
| `ctx.text(body, init)`          | `new Response` with `text/plain; charset=utf-8` | Default 200, init overrides                                  |
| `ctx.noContent()`               | `new Response(null,{status:204})`               | —                                                            |
| `ctx.redirect(path,status=302)` | `Response(null,{status,headers:{location}})`    | No body                                                      |
| `ctx.header/setHeaders`         | stage in WeakMap, applied by `applyHeaders`     | `Headers.set` overwrites multi-value names                   |
| `ctx.stream(setup,options)`     | SSE via `stream/` with heartbeat/frame          | Async iterables auto-convert to SSE in `wrapHandler:190-201` |
| File responses                  | native `Bun.file(...).stream()`                 | Verified by benchmark `/video` case                          |
| Contract status                 | `response.status` (including 204)               | `:214-223`                                                   |

## Recommendations

1. **R-06 (P1):** precompute `splitInput` result and per-part validators at boot;
   store on `RouteDefinition` as a compiled structure. Preserve `prepare`
   semantics.
2. **R-07 (P1):** avoid `applyHeaders` cloning by staging headers into the
   Response when it is constructed, or accept the clone but document it.
3. **R-09 (P1):** align query types; add `ctx.html` using `core/src/html.ts`.
4. **P2:** return a VALIDATION error for malformed JSON instead of silently
   `undefined`; document content-type behavior.
5. **P2:** add `Set-Cookie`-aware header staging (append instead of set).
6. **P2:** document that OpenAPI metadata is docs-only and does not drive
   runtime validation — a deliberate single-authority choice.

## Cross-references

- [13-routing-and-middleware.md](13-routing-and-middleware.md)
- [09-runtime-architecture.md](09-runtime-architecture.md)
