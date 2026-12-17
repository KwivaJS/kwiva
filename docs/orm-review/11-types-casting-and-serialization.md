# 11 — Types, casting and serialization

**Status:** Verified from source. No runtime type matrix was executed against a
real Postgres; PGlite behavior is what the integration tests exercise.

## Field kinds and Postgres types

`FieldKind` (`packages/core/src/model/fields.ts:6-19`): `id`, `uuid`, `string`,
`text`, `integer`, `bigint`, `float`, `boolean`, `date`, `time`, `dateTime`,
`enum`, `json`.

IR→DDL mapping (`migrations/ddl/apply.ts:29-56`):

| Kind               | Postgres type                                       |
| ------------------ | --------------------------------------------------- |
| id, uuid           | `uuid`                                              |
| string, text, enum | `text` (enum adds CHECK unless native enum storage) |
| integer            | `integer`                                           |
| bigint             | `bigint`                                            |
| float              | `double precision`                                  |
| boolean            | `boolean`                                           |
| date               | `date`                                              |
| time               | `time`                                              |
| dateTime           | `timestamptz`                                       |
| json               | `jsonb`                                             |

Not represented: decimal/numeric, arrays, binary/bytea, time zones as a
distinct concept, uuid v7 defaults (migration builder offers `uuidV7()`),
generated columns beyond search vector, range types, inet.

## Database → JavaScript

`normalizeValue` (`query/hydrate.ts:10-28`):

- bigint: `BigInt(value)` if not already bigint.
- date/dateTime: `new Date(value)` unless already a Date.
- json: `JSON.parse` when the driver returns a string, otherwise pass through.
- everything else: unchanged.

Consequences:

- PGlite/Bun SQL returning `int8` as string/number/bigint all normalize to
  bigint for declared bigint fields. Good.
- `numeric` is absent; `float` columns may arrive as number or string depending
  on driver/type and stay as-is for non-float kinds.
- `time` is a string; `date` becomes a JS `Date` at local midnight semantics of
  the driver's parse.
- `boolean` relies on the driver returning a boolean.
- JSONB is parsed to object by drivers that return objects; the hydrator parses
  strings.

Cross-driver equivalence: ADR-0010 claims tests assert JS-type parity across
dialects, but no test exercises the Bun SQL driver, so parity is **unverified**.
The hydrator is the intended equalizer.

## JavaScript → database

- `toDriver` (`query/state.ts:26-31`): Date and bigint pass through; any other
  object is `JSON.stringify`d; primitives pass.
- `applyWriteCasts` additionally stringifies `json`/`array` casts and coerces
  int/float/bool (`model/casts.ts:61-75`).

This means a plain object assigned to a `json` field goes to the driver as a
JSON string even without a cast (since `toDriver` stringifies all objects).
Arrays are also JSON-stringified, never sent as Postgres arrays.

## Model attributes

- Read casts apply at instance creation (`hydrate.ts:108-119`) and again after
  INSERT RETURNING (`persist.ts:141-146`).
- Write casts/mutators apply in `prepareWrite` on insert and on the dirty set
  for updates (`persist.ts:72,118-121`).
- Accessors are getters; mutators only run on persistence.
- `deletedAt`: soft delete sets a Date; restore deletes the property.

## Serialization

`toJSON` (`model/instance/serialize.ts`):

- own enumerable props only (relation handles are non-enumerable; eager-loaded
  relations become own enumerable values and are included),
- hidden/visible filtering,
- Dates → ISO strings,
- appends + computed fields added last.
- **BigInt is left as-is**, so `JSON.stringify(instance)` throws
  (`TypeError: Do not know how to serialize a BigInt`).

## Precision and time zones

- `timestamp`/`timestamptz`: DDL uses `timestamptz`; JS Date is an instant; the
  driver serializes with an offset. Consistent in principle.
- `date` (calendar date) round-tripping through JS Date is timezone-sensitive.
- Big integers: preserved as bigint in rows, lost in aggregates (`Number`).
- Decimals: unsupported as a first-class kind.

## Verdict

The normalization funnel is the right design; the type matrix is incomplete and
unverified on the production driver. **Optimize + test.** Score: **6/10**.
