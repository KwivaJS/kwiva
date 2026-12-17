# 03 — Model definition and metadata

**Status:** Verified findings; scoring is interpretation.

## Actual API

`defineModel(factory, options?)` where `factory: (f: FieldsApi) => F`
(`model/define-model.ts:40-46`). The brief's `defineModel({}, options, metadata)`
does not exist. Options are `ModelOptionsInput<F>` (`model/types.ts:136-165`):
name, timestamps, softDelete, audit, tenantField, permission, fillable, guarded,
hidden, visible, appends, computed, casts, accessors, mutators, globalScopes,
uniques, routes, primaryKey, scopes, hooks, indexes, search.

## Verified behavior

- **Implicit PK.** `ensureImplicitPk` promotes a declared field, honours
  `options.primaryKey`, or injects `id: f.id()` (`model/concerns/partition.ts:74-101`).
  `primaryKeyField` is the single resolver (`partition.ts:35-38`).
- **System fields.** timestamps/softDelete/audit inject `createdAt`, `updatedAt`,
  `deletedAt`, `createdBy`, `updatedBy` unless declared (`concerns/system-fields.ts`).
- **IR compile.** Field builders become `FieldDefinition`s with
  `column = toSnakeCase(name)`, kind, nullable, default, unique, indexed, PK,
  enum values; relations become `RelationDefinition` with kind/target/optional/
  throughModel/morphName (`model/compile-ir.ts:35-95`).
- **Table identity.** Comes from the exported const name at discovery:
  `bindName(name)` → `table = snake_case(pluralize(name))`
  (`model/register.ts:41-62`). Programmatic models must pass `name`.
- **Metadata ownership.** `BoundModel` (per model) holds the IR plus runtime
  metadata (hooks, scopes, casts, accessors, mutators, global scopes, fillable,
  guarded, tenant field) (`model/types.ts:171-191`). The registry maps names to
  model objects.
- **Registration.** `bindModel` stores the `BoundModel` in a `WeakMap`;
  `bindModelName` adds the model to a module-level `Map` keyed by exact and
  lowercase names (`model/register.ts:18-62`).
- **No caching of derived metadata.** `tableColumns`, `dataKeys` and kinds are
  rebuilt per call (`query/naming.ts:101-125`, `model/instance/internals.ts:24-36`).

## Risks

| Risk                                                                                    | Evidence                                                                   | Severity                                       |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| IR is mutable after definition despite "frozen" documentation                           | `concerns/class.ts:22-38`, `concerns/statics.ts:85-94`; no `Object.freeze` | High                                           |
| Global registry is shared process-wide                                                  | `model/register.ts:18-19`                                                  | High                                           |
| Two definitions with the same name throw at discovery time                              | `register.ts:46-52`                                                        | Medium (correct behavior, but order-dependent) |
| `resetRegistry` clears names but leaves IR/hook mutations on the model                  | `register.ts:88-97`                                                        | Medium                                         |
| Model identity is not intrinsic to `defineModel`; it depends on the exported const name | `register.ts` header comment                                               | Medium                                         |
| Relation kind metadata is IR; casts/accessors/mutators are runtime-only (not in IR)     | `model/types.ts:171-191`                                                   | Low (documented)                               |

## Typing

`RowOf<F>` = scalar fields (optional → `T | undefined`) + belongsTo `${K}Id` +
morphTo `${K}Id`/`${K}Type`; `InputOf<F>` = required/optional split from the
field brand (`model/types.ts:37-83`). `SystemFields<F,O>` unions injected
system keys (`types.ts:91-116`). `ScopeMapOf` turns scope options into typed
statics (`types.ts:124-130`).

Type/runtime mismatches found:

- `create(input: Partial<InputOf<F>>)` erases requiredness
  (`query/actions/read.ts:60`, `model/types.ts:306`).
- String refs are typed as field keys but treated as raw columns at runtime
  (`query/naming.ts:54-67`).
- `new Model(data)` is typed as `InstanceRow<F>` but returns a plain object, not
  a class instance (`model/concerns/class.ts:47-49`).

## Verdict

The definition API is coherent and Eloquent-shaped. Metadata ownership is
conceptually right but operationally weak: the IR is mutable shared state and
the registry is a process global. **Refactor** metadata into an immutable
definition plus per-app runtime state.

Score: **7/10** (definition surface), **5/10** (metadata engine).
