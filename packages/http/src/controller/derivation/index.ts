// @kwivajs/http — schema derivation (PAR-026): derive contract sections and
// object schemas with `partial`, `pick`, `omit`, `merge`. The `*Of` aliases
// match the parity plan's naming. Supported sources: Valibot object schemas
// (the `v` builders re-exported by @kwivajs/http) and plain object shapes;
// opaque Standard Schemas are rejected with a ValidationError.

export {
  isContract,
  merge,
  merge as mergeOf,
  omit,
  omit as omitOf,
  partial,
  partial as partialOf,
  pick,
  pick as pickOf,
} from "./contract";
export { SECTION_KEYS } from "./shape";
export type {
  ContractPatch,
  ContractSelection,
  DeepOmit,
  DeepPartial,
  DeepPick,
  DeriveContractOptions,
  DerivableField,
  DerivableSchema,
  DerivedContract,
  DerivedSchema,
  InferField,
  InferShape,
  MergeContract,
  MergeOutput,
  OmitContract,
  OutputOf,
  PartialContract,
  PartialOutput,
  PickContract,
  PlainShape,
  SectionKey,
  SectionSelection,
} from "./types";
