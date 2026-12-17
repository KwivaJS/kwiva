---
title: ADR-0022 — Model IR amendment: additive `search` block (frozen additive-only)
status: Accepted
date: 2026-11-06
scope: @kwivajs/core
---

# ADR-0022 — Model IR amendment: additive `search` block

## Context

ADR-0009 freezes the model IR at v1: additive-only changes are allowed;
nothing may rename, remove or narrow an existing field. ADR-0020 introduces a
declarative `search` block on models. This ADR records the exact IR shape.

## Decision

### D1 — `ModelSearchField` and `ModelSearchOptions` land in `@kwivajs/core`

```ts
export type SearchWeight = "A" | "B" | "C" | "D";

export interface ModelSearchField {
  /** camelCase field name from the model definition. */
  field: string;
  /** tsvector setweight class; default "A". */
  weight?: SearchWeight;
}

export interface ModelSearchOptions {
  /** Fields to index. */
  fields: ModelSearchField[];
  /** Postgres regconfig literal; default "english". */
  language?: string;
}
```

### D2 — `ModelDefinition["options"]` gains `search`

```ts
options: {
  …existing…
  /** Declarative search index (Postgres FTS, ADR-0020). */
  search?: ModelSearchOptions;
}
```

- Existing optional keys are untouched — `ModelSearchOptions` carries no
  required field beyond `fields`; `language` defaults at runtime.
- Missing `language` is **not** an error; the literal default `english` is
  materialized into the generated `tsvector` column.
- No `IR_VERSION` bump — additive change only (`IR_VERSION` stays 1).

### D3 — Compile + runtime

`compileOptions` passes `search` through unchanged; `BoundModel` exposes
`bound.ir.options.search`. The generated migration calls
`db.searchable(table, fields, { language })`.

### D4 — Hydration contract (additive)

Rows from `.search().get()` may include `searchRank: number` and
`headline: string` when requested. These keys pass through the hydrate step
raw (camelCase aliases emitted quoted in SQL).

## Consequences

- Consumers compiled against IR **must branch on `options.search === undefined`**;
  old consumers keep compiling unchanged.

**Related**: ADR-0009 (IR freeze), ADR-0020, ADR-0013, ADR-0021.
