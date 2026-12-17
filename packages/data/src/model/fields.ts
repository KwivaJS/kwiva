// Field + relation builders for `defineModel` (10-database.md#field-helpers).
//
// Builders carry phantom types (`__brand`) so `defineModel` infers the row
// and create-input shapes at compile time. Runtime payloads compile to core's
// frozen `FieldDefinition` / `RelationDefinition`.

import { KwivaError } from "@kwivajs/core";
import type { FieldKind, RelationKind } from "@kwivajs/core";

import type { ModelTarget } from "./registry";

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
  /** Vector width (`vector(n)`), only for `kind: "vector"` (ADR-0144). */
  dimensions?: number;
  description?: string;
}

/** Options accepted by `f.vector(...)`. */
export interface VectorFieldOptions {
  /** Vector width (`vector(n)`); omit for an unconstrained `vector`. */
  dimensions?: number;
}

/** Serializable runtime payload for one relation. */
export interface RelationRuntime {
  kind: RelationKind;
  target: string;
  optional: boolean;
  /** Intermediate model const name (through relations). */
  throughModel?: string;
  /** Morph name (polymorphic relations; default: the relation name). */
  morphName?: string;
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

/**
 * Chainable relation descriptor. `K` is the cardinality, `O` nullability,
 * `P` the extra pivot columns declared for manyToMany handles (type-only: the
 * migration owns the actual columns).
 */
export class RelationBuilder<
  K extends RelationKind = RelationKind,
  O extends boolean = false,
  P extends Record<string, unknown> = Record<string, unknown>,
> {
  /** Phantom brand for row inference (FK columns) and relation-name sets. */
  readonly __brand!: { kind: K; optional: O; relation: true; pivot: P };

  constructor(readonly desc: RelationRuntime) {}

  optional(): RelationBuilder<K, true, P> {
    return new RelationBuilder<K, true, P>({ ...this.desc, optional: true });
  }

  /**
   * Declare the pivot's extra columns so `attach`/`sync`/`toggle` type their
   * payload (`f.manyToMany("tag").withPivot<{ position: number }>()`).
   */
  withPivot<T extends Record<string, unknown>>(
    this: RelationBuilder<"manyToMany", O, P>
  ): RelationBuilder<"manyToMany", O, T> {
    return new RelationBuilder<"manyToMany", O, T>(this.desc);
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
  /** pgvector column; value is `number[]` (ADR-0144). */
  vector(options?: VectorFieldOptions): FieldBuilder<number[], false, false>;
  belongsTo(target: ModelTarget): RelationBuilder<"belongsTo", false>;
  hasOne(target: ModelTarget): RelationBuilder<"hasOne", false>;
  hasMany(target: ModelTarget): RelationBuilder<"hasMany", false>;
  manyToMany(target: ModelTarget): RelationBuilder<"manyToMany", false>;
  hasOneThrough(
    target: ModelTarget,
    through: ModelTarget
  ): RelationBuilder<"hasOneThrough", false>;
  hasManyThrough(
    target: ModelTarget,
    through: ModelTarget
  ): RelationBuilder<"hasManyThrough", false>;
  morphTo(): RelationBuilder<"morphTo", false>;
  morphMany(
    target: ModelTarget,
    name?: string
  ): RelationBuilder<"morphMany", false>;
  morphToMany(
    target: ModelTarget,
    name?: string
  ): RelationBuilder<"morphToMany", false>;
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
  return { ...makeFieldApi(), ...makeRelationApi() };
}

function makeFieldApi(): Omit<
  FieldsApi,
  | "belongsTo"
  | "hasOne"
  | "hasMany"
  | "manyToMany"
  | "hasOneThrough"
  | "hasManyThrough"
  | "morphTo"
  | "morphMany"
  | "morphToMany"
> {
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
    vector: (options = {}) => {
      const { dimensions } = options;
      if (
        dimensions !== undefined &&
        (!Number.isInteger(dimensions) || dimensions <= 0)
      ) {
        throw new KwivaError(
          "VALIDATION",
          "f.vector({ dimensions }) requires a positive integer"
        );
      }
      const desc: Partial<FieldRuntime> = {};
      if (dimensions !== undefined) desc.dimensions = dimensions;
      return field<number[]>("vector", desc);
    },
  };
}

/** Relation builders (`belongsTo` … `morphToMany`), split to stay small. */
function makeRelationApi(): Pick<
  FieldsApi,
  | "belongsTo"
  | "hasOne"
  | "hasMany"
  | "manyToMany"
  | "hasOneThrough"
  | "hasManyThrough"
  | "morphTo"
  | "morphMany"
  | "morphToMany"
> {
  return {
    belongsTo: (target: ModelTarget) => relation("belongsTo", target),
    hasOne: (target: ModelTarget) => relation("hasOne", target),
    hasMany: (target: ModelTarget) => relation("hasMany", target),
    manyToMany: (target: ModelTarget) => relation("manyToMany", target),
    hasOneThrough: (target: ModelTarget, through: ModelTarget) =>
      relation("hasOneThrough", target, { throughModel: through }),
    hasManyThrough: (target: ModelTarget, through: ModelTarget) =>
      relation("hasManyThrough", target, { throughModel: through }),
    morphTo: () => relation("morphTo", ""),
    morphMany: (target: ModelTarget, name?: string) =>
      relation("morphMany", target, morphName(name)),
    morphToMany: (target: ModelTarget, name?: string) =>
      relation("morphToMany", target, morphName(name)),
  };
}

function relation<K extends RelationKind>(
  kind: K,
  target: string,
  extra: Partial<RelationRuntime> = {}
): RelationBuilder<K, false> {
  return new RelationBuilder<K, false>({
    kind,
    target,
    optional: false,
    ...extra,
  });
}

function morphName(name?: string): Partial<RelationRuntime> {
  return name !== undefined ? { morphName: name } : {};
}

/** Narrow a factory value to a scalar field (vs a relation). */
export function isRelationBuilder(
  value:
    | FieldBuilder<unknown, boolean, boolean>
    | RelationBuilder<RelationKind, boolean>
): value is RelationBuilder<RelationKind, boolean> {
  return value instanceof RelationBuilder;
}
