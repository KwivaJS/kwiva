// Derivation types — shape inference for the schema/contract derivation
// helpers (`partial`, `pick`, `omit`, `merge`). Type-only: the runtime modules
// own the valibot calls and the structural Standard Schema builder.
//
// The helpers derive from exactly two source kinds:
// - Valibot object schemas (`v.object` and its strict/loose siblings), and
// - plain object shape descriptors (field → Standard Schema or nested shape).
// A `DerivedSchema<T>` is the structural Standard Schema surface those two
// kinds produce, carrying `~types` so `ContractInputOf`/`InferSection` keep
// exact request typing on derived contracts.

import type { Contract } from "../define-contract";
import type { StandardSchema } from "../define-controller";

/** Request sections a contract can declare. */
export type SectionKey = "body" | "query" | "params" | "headers" | "cookie";

/** Structural Standard Schema carrying a type-level input/output. */
export interface DerivedSchema<T = unknown> extends StandardSchema {
  readonly "~types"?: {
    readonly input: T;
    readonly output: T;
  };
}

/** A plain object shape: field → Standard Schema or nested shape. */
export type PlainShape =
  | { readonly [key: string]: DerivableField }
  | {
      readonly type: "object";
      readonly entries: Record<string, DerivableField>;
    };
export type DerivableField = StandardSchema | PlainShape;
export type DerivableSchema = StandardSchema | PlainShape;

/** Entries of a shape record (or of a REST-style structural descriptor). */
export type ShapeEntries<S> = S extends {
  readonly type: "object";
  readonly entries: infer E extends Record<string, DerivableField>;
}
  ? E
  : S extends Record<string, DerivableField>
    ? S
    : {};

/** Inferred output of a plain shape descriptor. */
export type InferShape<S extends PlainShape> = InferEntries<ShapeEntries<S>>;

type InferEntries<E extends Record<string, DerivableField>> = {
  [K in keyof E]: InferField<E[K]>;
};

/** Per-section selector: `true` = whole section, array = dot-path keys. */
export type SectionSelection = true | readonly string[];
export type ContractSelection = Partial<Record<SectionKey, SectionSelection>>;

/** Request-side patch accepted by `merge` (sections may be plain shapes). */
export type ContractPatch = Partial<Record<SectionKey, DerivableSchema>> & {
  response?: StandardSchema;
  status?: number;
};

/** Options shared by the contract-level helpers. */
export interface DeriveContractOptions<
  TOutput extends StandardSchema | undefined = StandardSchema | undefined,
> {
  /** Explicit output schema for the derived contract (never derived). */
  output?: TOutput;
  /** Success status for the derived contract (defaults to the base's). */
  status?: number;
}

/** Output type of a schema (`~types.output`, or the shape's inferred type). */
export type OutputOf<S> = S extends StandardSchema
  ? NonNullable<S> extends { readonly "~types"?: infer T }
    ? NonNullable<T> extends { readonly output: infer O }
      ? O
      : unknown
    : unknown
  : S extends PlainShape
    ? InferShape<S>
    : unknown;

/** Output type of one plain-shape field. */
export type InferField<F> = F extends StandardSchema
  ? OutputOf<F>
  : F extends PlainShape
    ? InferShape<F>
    : unknown;

/** Shallow partial (matches `v.partial`). */
export type PartialOutput<T> = { [K in keyof T]?: T[K] };

/** Flatten intersections for readable equality in type tests. */
export type Simplify<T> = { [K in keyof T]: T[K] } & {};

type UnionToIntersection<U> = (
  U extends unknown ? (arg: U) => void : never
) extends (arg: infer I) => void
  ? I
  : never;

type DeepPickOne<T, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? { [K in Head]: DeepPickOne<T[Head], Rest> }
    : {}
  : P extends keyof T
    ? { [K in P]: T[P] }
    : {};

/** Deep pick by dot paths (`"profile.email"`). */
export type DeepPick<T, K extends readonly string[]> = K extends readonly []
  ? {}
  : Simplify<UnionToIntersection<DeepPickOne<T, K[number]>>>;

type DeepOmitOne<T, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? Simplify<Omit<T, Head> & { [K in Head]: DeepOmitOne<T[Head], Rest> }>
    : T
  : P extends keyof T
    ? Omit<T, P>
    : T;

/** Deep omit by dot paths. */
export type DeepOmit<T, K extends readonly string[]> = K extends readonly [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? DeepOmit<DeepOmitOne<T, Head>, Rest>
  : T;

type DeepPartialOne<
  T,
  P extends string,
> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? Simplify<Omit<T, Head> & { [K in Head]: DeepPartialOne<T[Head], Rest> }>
    : T
  : P extends keyof T
    ? Simplify<Omit<T, P> & { [K in P]?: T[P] }>
    : T;

/** Deep partial by dot paths (only the named leaves become optional). */
export type DeepPartial<T, K extends readonly string[]> = K extends readonly [
  infer Head extends string,
  ...infer Rest extends string[],
]
  ? DeepPartial<DeepPartialOne<T, Head>, Rest>
  : T;

/** Merge two object outputs (patch wins on shared keys). */
export type MergeOutput<A, B> = Simplify<Omit<A, keyof B> & B>;

/** Declared schema of one request section (undefined when absent). */
export type SectionOf<
  C extends Contract,
  K extends SectionKey,
> = K extends keyof C["request"] ? C["request"][K] : undefined;

/** Output type of one request section. */
export type SectionOutput<C extends Contract, K extends SectionKey> = OutputOf<
  NonNullable<SectionOf<C, K>>
>;

type PartialSelection<S, Sel> = Sel extends true
  ? DerivedSchema<PartialOutput<OutputOf<S>>>
  : Sel extends readonly string[]
    ? DerivedSchema<DeepPartial<OutputOf<S>, Sel>>
    : DerivedSchema<PartialOutput<OutputOf<S>>>;

/** Request sections after `partial`. */
export type PartialContractSections<
  C extends Contract,
  Sel extends ContractSelection | undefined,
> = {
  [K in SectionKey]?: SectionOf<C, K> extends undefined
    ? undefined
    : Sel extends ContractSelection
      ? K extends keyof Sel
        ? PartialSelection<NonNullable<SectionOf<C, K>>, Sel[K]>
        : SectionOf<C, K>
      : PartialSelection<NonNullable<SectionOf<C, K>>, undefined>;
};

/** Request sections after `pick` (unselected sections drop out). */
export type PickContractSections<
  C extends Contract,
  Sel extends ContractSelection,
> = {
  [K in keyof Sel]?: K extends SectionKey
    ? SectionOf<C, K> extends undefined
      ? undefined
      : Sel[K] extends true
        ? SectionOf<C, K>
        : Sel[K] extends readonly string[]
          ? DerivedSchema<DeepPick<SectionOutput<C, K>, Sel[K]>>
          : never
    : never;
};

/** Request sections after `omit` (`true` drops a whole section). */
export type OmitContractSections<
  C extends Contract,
  Sel extends ContractSelection,
> = {
  [K in SectionKey]: SectionOf<C, K> extends undefined
    ? undefined
    : K extends keyof Sel
      ? Sel[K] extends true
        ? undefined
        : Sel[K] extends readonly string[]
          ? DerivedSchema<DeepOmit<SectionOutput<C, K>, Sel[K]>>
          : SectionOf<C, K>
      : SectionOf<C, K>;
};

/** Normalize a plain shape to the structural schema it becomes at runtime. */
export type NormalizeDerivable<S> = S extends PlainShape
  ? DerivedSchema<InferShape<S>>
  : S;

/** Section of a merge patch (never a contract's own section). */
type PatchSection<
  P extends Contract | ContractPatch,
  K extends SectionKey,
> = P extends ContractPatch ? P[K] : undefined;

/** Request sections after `merge` with a contract or a section patch. */
export type MergeContractSections<
  C extends Contract,
  P extends Contract | ContractPatch,
> = P extends Contract
  ? {
      [K in SectionKey]: SectionOf<P, K> extends undefined
        ? SectionOf<C, K>
        : SectionOf<C, K> extends undefined
          ? SectionOf<P, K>
          : DerivedSchema<
              MergeOutput<
                SectionOutput<C, K>,
                OutputOf<NonNullable<SectionOf<P, K>>>
              >
            >;
    }
  : {
      [K in SectionKey]: PatchSection<P, K> extends undefined
        ? SectionOf<C, K>
        : SectionOf<C, K> extends undefined
          ? NormalizeDerivable<NonNullable<PatchSection<P, K>>>
          : DerivedSchema<
              MergeOutput<
                SectionOutput<C, K>,
                OutputOf<NormalizeDerivable<NonNullable<PatchSection<P, K>>>>
              >
            >;
    };

/** Response side of a derived contract (explicit output only). */
export type DerivedResponse<
  C extends Contract,
  O extends StandardSchema | undefined,
> = O extends StandardSchema
  ? Simplify<Omit<C["response"], "schema"> & { schema: O }>
  : C["response"];

/** A contract with derived request sections and (optionally) output. */
export type DerivedContract<
  C extends Contract,
  S extends Partial<Record<SectionKey, StandardSchema | undefined>>,
  O extends StandardSchema | undefined = undefined,
> = Contract<Omit<C["request"], SectionKey> & S, DerivedResponse<C, O>>;

export type PartialContract<
  C extends Contract,
  Sel extends ContractSelection | undefined = undefined,
  O extends StandardSchema | undefined = undefined,
> = DerivedContract<C, PartialContractSections<C, Sel>, O>;

export type PickContract<
  C extends Contract,
  Sel extends ContractSelection,
  O extends StandardSchema | undefined = undefined,
> = DerivedContract<C, PickContractSections<C, Sel>, O>;

export type OmitContract<
  C extends Contract,
  Sel extends ContractSelection,
  O extends StandardSchema | undefined = undefined,
> = DerivedContract<C, OmitContractSections<C, Sel>, O>;

export type MergeContract<
  C extends Contract,
  P extends Contract | ContractPatch,
  O extends StandardSchema | undefined = undefined,
> = DerivedContract<C, MergeContractSections<C, P>, O>;
