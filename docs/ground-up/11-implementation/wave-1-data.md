# Wave 1 · Data security and correctness

> Owner: Agent D. Path: `packages/data/src/**` only.
> Design reference: `01-current-state/security-analysis.md` (S-2..S-4),
> `05-infrastructure/orm-architecture.md` §10.
> Non-overlap rule: no relation/migration redesign in this wave; those are Wave 2.

## 1. Goal

Fix the REST auto-route correctness and security defects with regression tests,
and close the tenant-safety hole in `upsert`.

## 2. Required fixes

### D-1. Field → column mapping in REST filters and sorts

**Files:** `src/rest/parse-rest-query.ts`, `src/rest/routes.ts`.
Filters/sorts must resolve a model field name to its actual column (camelCase →
snake_case) and reject unknown fields with a 400-style `VALIDATION` error. No raw
string is passed to `where`/`orderBy` as a column.

### D-2. Comparison operators

`gte`, `lte`, `gt`, `lt`, `ne` must be applied as operators, not equality
(`parse-rest-query.ts:270-281`).

### D-3. Grouped multi-value filters

`filter.status=a,b` must produce `(status = a OR status = b)` **and** keep the
other filters applied: the OR group is one node ANDed with the rest.

### D-4. Relation filters

Validate a relation filter's child field against the relation target's fields,
not the parent's (`parse-rest-query.ts:99-106`).

### D-5. Scoped metadata count

`meta.total` must use the same filtered, searched, trashed and tenant-scoped
query as the list (`routes.ts:215`).

### D-6. `select` array

Spread field refs instead of passing the array as one raw ref
(`parse-rest-query.ts:288`).

### D-7. `upsert` tenant safety

If the model is tenant-scoped and neither `match` nor `values` carries the tenant
field, throw instead of returning `{}` / performing an unscoped lookup
(`src/runtime/db.ts:16-17,48-61`).

### D-8. Remove dead import

`parsePagination` imported but unused in `routes.ts:27`.

## 3. Tests (required)

```
packages/data/src/rest/parse-rest-query.test.ts   (new/extended)
packages/data/src/rest/routes.test.ts             (new/extended)
packages/data/src/runtime/db.test.ts              (extended)
```

Each fix gets a test that fails before and passes after. Include:

- camelCase filter maps to the column and queries correctly;
- unknown field rejected;
- `gte` returns the right rows;
- multi-value + another filter returns the intersection of the OR group and the other filter;
- relation filter on a child field accepted, parent field rejected;
- `meta.total` equals the number of rows the list would return under filters;
- `select=id,title` returns only those columns;
- tenant-scoped `upsert` without tenant throws.

## 4. Acceptance

- [ ] `bun test packages/data` green.
- [ ] `bun run typecheck` green.
- [ ] No public API additions beyond what is needed (report any).
- [ ] No change to relation loading or migration code in this wave.
- [ ] Each test is proven to fail on the pre-fix code (state it in the report).

## 5. Hazards

- The REST parser is used by the `http` auto-REST mount; changing error behavior may affect tests in other packages. Report any cross-package need.
- Keep the `RestRouteSpec` contract stable.
