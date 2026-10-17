---
title: ADR-0015 — defineContract, the request/response contract factory
status: Accepted
date: 2026-10-14
scope: @kwiva/http
---

# ADR-0015 — defineContract, the request/response contract factory

> **Amends ADR-0009 (2026-10-14).** `defineContract` joins the `defineX`
> surface as the app-facing request/response construct. Its `make:`
> generator lands at M8 with the other generators (deferred, per the
> existing pattern) — the factory ships first.

## Context

Route contracts had three gaps. First, the `input` object validated only
`body` and `query`; declared `params`, `headers`, and `cookie` sections
parsed but never ran, so path params reached handlers as untyped strings
and apps wrote their own `routeParam`-style helpers. Second, `ctx.input`
was untyped (`unknown` body, `Record<string, string>` params), forcing a
cast at every handler — the opposite of the NestJS DTO experience, where
the handler argument type follows the declared DTO. Third, there was no
Laravel-shaped home for per-route authorization (`FormRequest::authorize`),
pre-validation normalization (`prepareForValidation`), or wire mapping
(API Resources): authorization lived only in middleware, and views were
mapped by hand before `output` validation.

## Decision

One factory covers both sides of a route:

```ts
const createPost = defineContract({
  request: {
    body: v.object({ title: v.pipe(v.string(), v.minLength(1)) }),
    authorize: (ctx) => ctx.user !== null,
    prepare: (raw) => raw,
  },
  response: {
    schema: postView,
    status: 201,
    transform: (row) => viewOf(row),
  },
});

api.post("/", { contract: createPost, handler: createPostHandler });
```

The rules:

1. **Sections.** `request` accepts `body`, `query`, `params`, `headers`,
   and `cookie` Standard Schemas. The pipeline validates every declared
   section; the composed `input` keeps the sectioned Standard Schema shape
   (`entries`), so `splitInput`, OpenAPI references, and `route:list` work
   unchanged.
2. **Hooks.** `authorize` runs after the middleware pre-pass (inside the
   established auth scope) and rejects with `FORBIDDEN` unless it returns
   `true`. `prepare` normalizes raw input before validation. `transform`
   maps the handler result to the wire shape before `output` validation,
   and `status` sets the success status. Raw `Response` returns and SSE
   streams bypass the response side.
3. **Typing.** The contract is generic over its request/response option
   shapes; `ContractInputOf`/`ContractOutputOf` recover value types
   (valibot `~types` infer exactly, other Standard Schemas degrade to the
   untyped defaults). The builder's contract overload types the handler
   context from the contract, and path-template params (`/:id`) merge
   under an explicit `params` schema — schema wins, template fills the
   rest. Raw `input`/`output` routes keep working with untyped `ctx`
   (backward compatible, no migration required).
4. **Placement.** Contracts live in `src/app/http/contracts/` as plain
   modules imported by controllers — they are not discovered units
   (ADR-0013). `defineRoute` accepts them for reusable routes (schema-only
   params there; the path template is known only at the builder call).

## Rationale

- One reusable unit replaces three scattered concerns (sectioned schemas,
  per-route authorization, wire mapping) with the Laravel/NestJS shape
  developers already know.
- Additive typing: inference is opt-in per route via `contract`, so no
  existing controller changes meaning and no framework-wide type rewrite
  was needed.
- The composed `input` stays a sectioned Standard Schema, so docs,
  manifests, and the validation pipeline required no parallel contract
  plumbing.

## Consequences

- `defineContract` is app-facing surface: it follows the `defineX`
  covenant (ADR-0009) — factory now, `make:contract` generator at M8.
- Handlers on contract routes get typed `ctx.input.body/query/params`; code
  that relied on untyped `ctx` (casts, `routeParam` helpers) can be deleted
  as controllers migrate.
- `authorize` sees middleware-established context but not per-request
  resolvers (it runs before them); resolver-dependent checks stay in
  route `beforeHandle` hooks or middleware.
- Validation errors still fail fast on the first invalid section; field
  keys stay unprefixed (`title`, not `body.title`), matching the existing
  error contract.
