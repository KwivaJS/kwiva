// Field + relation builders for `defineModel` (10-database.md#field-helpers).
//
// Builders carry phantom types (`__brand`) so `defineModel` infers the row
// and create-input shapes at compile time. Runtime payloads compile to core's
// frozen `FieldDefinition` / `RelationDefinition`.

import type { FieldKind, RelationKind } from "@kwiva/core";

/** Serializable runtime payload for one scalar field. */
export interface FieldRuntime {
  kind: FieldKind;
  optional: boolean;
  hasDefault: boolean;
  defaultValue?: unknown;
  unique: boolean;
  indexed: boolean;
  primaryKey: boolean;
  enumValues?: string[];
  description?: string;
}

/** Serializable runtime payload for one relation. */
export interface RelationRuntime {
  kind: RelationKind;
  target: string;
  optional: boolean;
}

/**
 * Chainable scalar-field descriptor. `T` is the hydrated TS type, `O`
 * whether the field is optional, `D` whether it has a default (optional in
 * create input). `id()` returns `D = true` — the framework generates it.
 */
export class FieldBuilder<
  T = unknown,
  O extends boolean = false,
  D extends boolean = false,
> {
  /** Phantom brand for row/input inference (no runtime cost). */
  readonly __brand!: { value: T; optional: O; hasDefault: D };

  constructor(readonly desc: FieldRuntime) {}

  private clone(patch: Partial<FieldRuntime>): FieldBuilder<T, O, D> {
    return new FieldBuilder<T, O, D>({ ...this.desc, ...patch });
  }

  optional(): FieldBuilder<T, true, D> {
    return new FieldBuilder<T, true, D>({ ...this.desc, optional: true });
  }

  default(value: T): FieldBuilder<T, O, true> {
    return new FieldBuilder<T, O, true>({
      ...this.desc,
      hasDefault: true,
      defaultValue: value,
    });
  }

  unique(): FieldBuilder<T, O, D> {
    return this.clone({ unique: true });
  }

  indexed(): FieldBuilder<T, O, D> {
    return this.clone({ indexed: true });
  }

  describe(text: string): FieldBuilder<T, O, D> {
    return this.clone({ description: text });
  }
}

/** Chainable relation descriptor. `K` is the cardinality, `O` nullability. */
export class RelationBuilder<
  K extends RelationKind = RelationKind,
  O extends boolean = false,
> {
  /** Phantom brand for row inference (FK columns) and relation-name sets. */
  readonly __brand!: { kind: K; optional: O; relation: true };

  constructor(readonly desc: RelationRuntime) {}

  optional(): RelationBuilder<K, true> {
    return new RelationBuilder<K, true>({ ...this.desc, optional: true });
  }
}

export type AnyField = FieldBuilder<never, boolean, boolean>;
export type AnyRelation = RelationBuilder<RelationKind, boolean>;
export type FieldsRecord = Record<
  string,
  | FieldBuilder<unknown, boolean, boolean>
  | RelationBuilder<RelationKind, boolean>
>;

/** The `f` object handed to a `defineModel` fields factory. */
export interface FieldsApi {
  id(): FieldBuilder<string, false, true>;
  uuid(): FieldBuilder<string, false, false>;
  string(): FieldBuilder<string, false, false>;
  text(): FieldBuilder<string, false, false>;
  integer(): FieldBuilder<number, false, false>;
  bigint(): FieldBuilder<bigint, false, false>;
  float(): FieldBuilder<number, false, false>;
  boolean(): FieldBuilder<boolean, false, false>;
  date(): FieldBuilder<Date, false, false>;
  dateTime(): FieldBuilder<Date, false, false>;
  time(): FieldBuilder<string, false, false>;
  enum<V extends string>(...values: V[]): FieldBuilder<V, false, false>;
  json<T = unknown>(): FieldBuilder<T, false, false>;
  belongsTo(target: string): RelationBuilder<"belongsTo", false>;
  hasOne(target: string): RelationBuilder<"hasOne", false>;
  hasMany(target: string): RelationBuilder<"hasMany", false>;
  manyToMany(target: string): RelationBuilder<"manyToMany", false>;
}

function field<T, O extends boolean = false, D extends boolean = false>(
  kind: FieldKind,
  desc: Partial<FieldRuntime> = {}
): FieldBuilder<T, O, D> {
  return new FieldBuilder<T, O, D>({
    kind,
    optional: false,
    hasDefault: false,
    unique: false,
    indexed: false,
    primaryKey: false,
    ...desc,
  });
}

/** Build the `f` API (one instance per `defineModel` call). */
export function makeFieldsApi(): FieldsApi {
  return {
    id: () =>
      field<string, false, true>("id", {
        primaryKey: true,
        unique: true,
        indexed: true,
        hasDefault: true,
      }),
    uuid: () => field<string>("uuid"),
    string: () => field<string>("string"),
    text: () => field<string>("text"),
    integer: () => field<number>("integer"),
    bigint: () => field<bigint>("bigint"),
    float: () => field<number>("float"),
    boolean: () => field<boolean>("boolean"),
    date: () => field<Date>("date"),
    dateTime: () => field<Date>("dateTime"),
    time: () => field<string>("time"),
    enum: <V extends string>(...values: V[]) =>
      field<V>("enum", { enumValues: [...values] }) as FieldBuilder<
        V,
        false,
        false
      >,
    json: <T = unknown>() => field<T>("json"),
    belongsTo: (target: string) =>
      new RelationBuilder<"belongsTo", false>({
        kind: "belongsTo",
        target,
        optional: false,
      }),
    hasOne: (target: string) =>
      new RelationBuilder<"hasOne", false>({
        kind: "hasOne",
        target,
        optional: false,
      }),
    hasMany: (target: string) =>
      new RelationBuilder<"hasMany", false>({
        kind: "hasMany",
        target,
        optional: false,
      }),
    manyToMany: (target: string) =>
      new RelationBuilder<"manyToMany", false>({
        kind: "manyToMany",
        target,
        optional: false,
      }),
  };
}

/** Narrow a factory value to a scalar field (vs a relation). */
export function isRelationBuilder(
  value:
    | FieldBuilder<unknown, boolean, boolean>
    | RelationBuilder<RelationKind, boolean>
): value is RelationBuilder<RelationKind, boolean> {
  return value instanceof RelationBuilder;
}
