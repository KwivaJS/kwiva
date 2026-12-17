# 04 — Model instance and persistence

**Status:** Verified from source.

## Construction and hydration

- `createInstance(bound, data, exists)` creates a plain object from
  `InstanceBase.prototype`, applies read casts **in place**, assigns data as own
  properties, attaches accessor getters, defines one relation getter per
  relation, and stores internals (`bound`, `exists`, `original`, `preSave`) in a
  WeakMap (`model/instance/hydrate.ts:108-140`, `internals.ts:12-22`).
- `new Model(data)` returns exactly that object; `instanceof Model` is false
  (`model/concerns/class.ts:47-49`).
- Hydration cost per row: read-cast walk, `Object.assign`, N accessor
  `defineProperty`, R relation `defineProperty`, WeakMap set, snapshot.
- `snapshot` iterates all IR field keys plus FK aliases and copies values
  shallowly (`instance/diff.ts:6-15`). JSON objects are shared by reference.

## Attribute management

- Casts (`options.casts`) apply on read (`castValue`) and on write
  (`applyWriteCasts`: json/array → JSON text, int/float/bool normalized)
  (`model/casts.ts`).
- Accessors are enumerable getters defined per instance; they are included in
  `toJSON` because they are own enumerable properties (`model/derived.ts:17-32`).
- Mutators run on write over the data being persisted (`derived.ts:34-45`).
- Defaults: `stampDefaults` fills uuid PKs with `crypto.randomUUID()` and other
  `hasDefault` fields with the IR default. It also writes `undefined` for
  defaulted system fields with no default value (`instance/hydrate.ts:35-48`).
- Consistency: hydrated and new instances share the same pipeline, except that
  `insertNew` re-applies read casts after hydration (`persist.ts:141-146`).

## Dirty tracking

- Original snapshot vs current snapshot; structural equality handles bigint,
  Date, arrays, `Uint8Array`, plain objects (`instance/diff.ts:17-76`).
- **Nested JSON mutation is not detected** because snapshots share object
  references (`diff.ts:6-15` + `persist.ts:58-66`).
- Numeric type differences (`"1"` vs `1`) are "dirty"; the hydrator normalizes
  bigint but not decimals.
- `wasChanged` compares against `preSave`, captured at update start.
- Resetting: `original = snapshot(...)` after successful save.

## Persistence

- Every `save/delete/forceDelete/restore` opens a transaction
  (`persist.ts:23-33,166-270`).
- Update path: dirty-only `UPDATE ... WHERE pk = ?`, timestamps `updatedAt`,
  hooks `beforeSave/beforeUpdate/afterUpdate/afterSave`.
- Insert path: filtered input, mutators/casts, defaults, timestamps,
  `INSERT ... RETURNING *`, hydrate + read casts, `afterCreate/afterSave`.
- Delete: soft delete sets `deleted_at` when configured; otherwise DELETE.
  Returns `true` even if no row matched.
- Restore: `deleted_at = null`, then `delete instance.deletedAt`.
- Mass assignment: `filterInput` enforces guarded (wins) then fillable
  (`hydrate.ts:16-27`).
- No optimistic locking, no affected-row verification, no model events beyond
  hooks, no cancellation semantics for hooks.

## Verdict

Correct for the happy path; weak for concurrency and nested mutation.
**Optimize/refactor**, not replace.

Score: **6/10** persistence, **6/10** dirty tracking, **5/10** lifecycle.
