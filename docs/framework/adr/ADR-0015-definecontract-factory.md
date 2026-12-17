---
title: ADR-0015 — defineContract, the request/response contract factory
status: Accepted
date: 2026-10-14
scope: @kwivajs/http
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

## Amendment (2026-12-16) — schema derivation

> **Amends ADR-0015 (PAR-026).** Adds `partial`, `pick`, `omit`, and `merge`
> (aliased `partialOf`, `pickOf`, `omitOf`, `mergeOf`) to the contract
> surface. No new decision number: this is the same contract factory
> gaining derivation, not a new construct.

### Context

Contracts are reusable, but a create contract and its update variant
restated the same fields, and a route that accepts a subset of a body
duplicated the object schema by hand. `@nestjs/mapped-types` solves the DTO
version with `PartialType`/`PickType`/`OmitType`/`IntersectionType`; the
framework needed the equivalent over contracts and raw object schemas.

### Decision

1. **Two input kinds only.** Derivation accepts Valibot object schemas
   (`v.object`, `v.strictObject`, `v.looseObject`) and plain object shape
   descriptors (a record of field → Standard Schema, a nested shape, or the
   REST-style `{ type: "object", entries }` descriptor). Any other Standard
   Schema is opaque: the helper throws `ValidationError` naming the helper
   and the schema (`pick() cannot derive from zod "object" Standard Schema`)
   rather than guessing at its fields.
2. **Contracts stay contracts.** Given a `defineContract` result, the
   helpers operate on the `input.entries` section map (`body`, `query`,
   `params`, `headers`, `cookie`) and rebuild through `defineContract`, so
   `splitInput`, the pipeline, typed handlers, and OpenAPI keep working.
   `authorize`/`prepare` are preserved. `pick` keeps only selected sections,
   `omit` can drop a whole section with `true`, `partial` defaults to every
   section, and `merge` accepts another contract or a section patch.
3. **Nested derivation.** Key lists are dot paths (`"profile.email"`),
   grouped by head and re-derived recursively. Flat lists use Valibot's own
   `v.partial`/`v.pick`/`v.omit`/`v.entriesFromObjects`; nested results
   rebuild with `v.object` when every entry is still Valibot, or with a
   structural Standard Schema otherwise.
4. **Plain shapes validate.** A shape becomes a structural Standard Schema
   (the `rest-schema.ts` shape: `type`, `entries`, `~standard`) whose
   `validate` delegates each field to its own Standard Schema, keeping
   nested transforms and issue paths. Optional fields use Valibot's
   `v.optional` when possible and a structural twin otherwise.
5. **Output is explicit.** The response schema is never derived from the
   request side; a helper sets `output` only when given `output` (or a patch
   contract carries a response schema). Status and transform otherwise pass
   through unchanged.

### Consequences

- Request schemas remain the single source of truth: an update contract is
  `partial(createContract)` and a show route is `pick(Contract, { params: true })`.
- Valibot-derived sections keep exact `~types` inference and JSON Schema
  output for OpenAPI; plain shapes infer their field types but document only
  as far as the converter can read the structural shape.
- Opaque vendors stay usable as plain contract sections; they are only
  rejected when a helper must introspect them.
- `merge` and `omit` share their names with `@kwivajs/core`'s object helpers;
  the `mergeOf`/`omitOf` (and `partialOf`/`pickOf`) aliases are the
  collision-free spelling when both packages are imported together.
