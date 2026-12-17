// Public derivation entry points: every helper works on a `defineContract`
// result (deriving its section map and returning a Contract of the same
// shape) and on a single Valibot object schema / plain shape. The output
// schema is only ever set from an explicit argument — never derived from the
// request side.

import { ValidationError } from "@kwivajs/core";

import {
  defineContract,
  type Contract,
  type ContractRequestOptions,
} from "../define-contract";
import type { StandardSchema } from "../define-controller";
import { mergeSchema, omitSchema, partialSchema, pickSchema } from "./schema";
import { isRecord, normalizeDerivable, SECTION_KEYS } from "./shape";
import type {
  ContractPatch,
  ContractSelection,
  DeepOmit,
  DeepPartial,
  DeepPick,
  DerivableSchema,
  DeriveContractOptions,
  DerivedSchema,
  MergeContract,
  MergeOutput,
  OmitContract,
  OutputOf,
  PartialOutput,
  PickContract,
  PartialContract,
} from "./types";

/** Structural check: a `defineContract` result (not a patch or a schema). */
export function isContract(value: unknown): value is Contract {
  return (
    isRecord(value) &&
    isRecord(value["request"]) &&
    isRecord(value["response"]) &&
    isRecord(value["input"])
  );
}

/** The contract's `input.entries` section map (body/query/params/…). */
function contractEntries(contract: Contract): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  const source = contract.input.entries;
  for (const key of SECTION_KEYS) {
    if (source[key] !== undefined) entries[key] = source[key];
  }
  return entries;
}

/** Rebuild a contract from derived sections, preserving hooks and response. */
function contractFrom(
  contract: Contract,
  sections: Record<string, unknown>,
  options: DeriveContractOptions = {}
): Contract {
  const request: Record<string, unknown> = { ...contract.request };
  for (const key of SECTION_KEYS) delete request[key];
  for (const key of SECTION_KEYS) {
    if (sections[key] !== undefined) request[key] = sections[key];
  }
  const response =
    options.output !== undefined
      ? { ...contract.response, schema: options.output }
      : contract.response;
  const withStatus =
    options.status !== undefined
      ? { ...response, status: options.status }
      : response;
  return defineContract({
    request: request as ContractRequestOptions,
    response: withStatus,
  });
}

function partialContract(
  contract: Contract,
  options: DeriveContractOptions & { sections?: ContractSelection }
): Contract {
  const entries = contractEntries(contract);
  const sections: Record<string, unknown> = { ...entries };
  for (const key of SECTION_KEYS) {
    const schema = entries[key];
    if (schema === undefined) continue;
    const selector = options.sections?.[key];
    if (options.sections !== undefined && selector === undefined) continue;
    sections[key] =
      selector === undefined || selector === true
        ? partialSchema(schema as DerivableSchema)
        : partialSchema(schema as DerivableSchema, selector);
  }
  return contractFrom(contract, sections, options);
}

function pickContract(
  contract: Contract,
  selection: ContractSelection,
  options: DeriveContractOptions
): Contract {
  const entries = contractEntries(contract);
  const sections: Record<string, unknown> = {};
  for (const key of SECTION_KEYS) {
    const selector = selection[key];
    if (selector === undefined) continue;
    const schema = entries[key];
    if (schema === undefined) {
      throw new ValidationError(
        `pick() selected "${key}" but the contract declares no ${key} schema`
      );
    }
    sections[key] =
      selector === true
        ? schema
        : pickSchema(schema as DerivableSchema, selector);
  }
  return contractFrom(contract, sections, options);
}

function omitContract(
  contract: Contract,
  selection: ContractSelection,
  options: DeriveContractOptions
): Contract {
  const entries = contractEntries(contract);
  const sections: Record<string, unknown> = { ...entries };
  for (const key of SECTION_KEYS) {
    const selector = selection[key];
    const schema = entries[key];
    if (selector === undefined || schema === undefined) continue;
    if (selector === true) delete sections[key];
    else sections[key] = omitSchema(schema as DerivableSchema, selector);
  }
  return contractFrom(contract, sections, options);
}

function patchEntries(patch: ContractPatch): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  for (const key of SECTION_KEYS) {
    const schema = patch[key];
    if (schema !== undefined) entries[key] = schema;
  }
  return entries;
}

function mergeContract(
  contract: Contract,
  patch: Contract | ContractPatch,
  options: DeriveContractOptions
): Contract {
  const base = contractEntries(contract);
  const next = isContract(patch) ? contractEntries(patch) : patchEntries(patch);
  const sections: Record<string, unknown> = { ...base };
  for (const key of SECTION_KEYS) {
    const schema = next[key];
    if (schema === undefined) continue;
    const current = base[key];
    sections[key] =
      current === undefined
        ? normalizeDerivable(schema as DerivableSchema)
        : mergeSchema(current as DerivableSchema, schema as DerivableSchema);
  }
  const patchResponse = isContract(patch)
    ? patch.response
    : { schema: patch.response, status: patch.status };
  return contractFrom(contract, sections, {
    output: options.output ?? patchResponse.schema,
    status: options.status ?? patchResponse.status,
  });
}

function contractOptions(
  arg: unknown
): DeriveContractOptions & { sections?: ContractSelection } {
  if (Array.isArray(arg)) {
    throw new ValidationError(
      "partial() on a contract takes a section selection object " +
        '({ body: ["title"] }), not a key array'
    );
  }
  return (arg ?? {}) as DeriveContractOptions & {
    sections?: ContractSelection;
  };
}

// ── partial ─────────────────────────────────────────────────────────────────

export function partial<
  C extends Contract,
  O extends StandardSchema | undefined = undefined,
>(
  contract: C,
  options?: DeriveContractOptions<O>
): PartialContract<C, undefined, O>;
export function partial<
  C extends Contract,
  const Sel extends ContractSelection,
  O extends StandardSchema | undefined = undefined,
>(
  contract: C,
  options: DeriveContractOptions<O> & { sections: Sel }
): PartialContract<C, Sel, O>;
export function partial<S extends DerivableSchema>(
  schema: S
): DerivedSchema<PartialOutput<OutputOf<S>>>;
export function partial<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepPartial<OutputOf<S>, K>>;
export function partial(
  input: Contract | DerivableSchema,
  arg?:
    | readonly string[]
    | (DeriveContractOptions & { sections?: ContractSelection })
): Contract | DerivedSchema {
  if (isContract(input)) return partialContract(input, contractOptions(arg));
  return arg === undefined
    ? partialSchema(input)
    : partialSchema(input, arg as readonly string[]);
}

// ── pick ────────────────────────────────────────────────────────────────────

export function pick<
  C extends Contract,
  const Sel extends ContractSelection,
  O extends StandardSchema | undefined = undefined,
>(
  contract: C,
  selection: Sel,
  options?: DeriveContractOptions<O>
): PickContract<C, Sel, O>;
export function pick<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepPick<OutputOf<S>, K>>;
export function pick(
  input: Contract | DerivableSchema,
  selection: ContractSelection | readonly string[],
  options?: DeriveContractOptions
): Contract | DerivedSchema {
  if (isContract(input)) {
    return pickContract(input, selection as ContractSelection, options ?? {});
  }
  return pickSchema(input, selection as readonly string[]);
}

// ── omit ────────────────────────────────────────────────────────────────────

export function omit<
  C extends Contract,
  const Sel extends ContractSelection,
  O extends StandardSchema | undefined = undefined,
>(
  contract: C,
  selection: Sel,
  options?: DeriveContractOptions<O>
): OmitContract<C, Sel, O>;
export function omit<
  S extends DerivableSchema,
  const K extends readonly string[],
>(schema: S, keys: K): DerivedSchema<DeepOmit<OutputOf<S>, K>>;
export function omit(
  input: Contract | DerivableSchema,
  selection: ContractSelection | readonly string[],
  options?: DeriveContractOptions
): Contract | DerivedSchema {
  if (isContract(input)) {
    return omitContract(input, selection as ContractSelection, options ?? {});
  }
  return omitSchema(input, selection as readonly string[]);
}

// ── merge ──────────────────────────────────────────────────────────────────

export function merge<
  C extends Contract,
  P extends Contract | ContractPatch,
  O extends StandardSchema | undefined = undefined,
>(
  contract: C,
  patch: P,
  options?: DeriveContractOptions<O>
): MergeContract<C, P, O>;
export function merge<B extends DerivableSchema, P extends DerivableSchema>(
  base: B,
  patch: P
): DerivedSchema<MergeOutput<OutputOf<B>, OutputOf<P>>>;
export function merge(
  input: Contract | DerivableSchema,
  patch: Contract | ContractPatch | DerivableSchema,
  options?: DeriveContractOptions
): Contract | DerivedSchema {
  if (isContract(input)) {
    return mergeContract(
      input,
      patch as Contract | ContractPatch,
      options ?? {}
    );
  }
  return mergeSchema(input, patch as DerivableSchema);
}
