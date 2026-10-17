// defineContract — one typed contract for a route's request + response.
//
// A contract bundles the sectioned request schemas (`body`, `query`,
// `params`, `headers`, `cookie`) with the Laravel-style hooks apps expect
// (`authorize`, `prepare`) and the response side (`schema`, `status`,
// `transform`). The composed `input` stays a Standard Schema with `entries`,
// so `splitInput`, the pipeline, and OpenAPI keep working unchanged.
//
// Typing: the contract is generic over its request/response option shapes,
// so `ContractInputOf`/`ContractOutputOf` recover the validated value types
// (valibot schemas infer exactly; other Standard Schemas degrade to the
// untyped defaults). Route params additionally merge the `:param` segments
// of the mount path, with an explicit `params` schema winning.

import type { HttpContext, HttpInput } from "../pipeline/context";
import type { RouteOptions, StandardSchema } from "./define-controller";

/** Raw (pre-validation) request parts handed to `prepare`. */
export interface ContractRawInput {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  headers: Record<string, string | undefined>;
  cookies: Record<string, string>;
}

/** Normalize raw input before validation (may be partial; `void` = no-op). */
export type ContractPrepare = (
  raw: ContractRawInput
) =>
  Partial<ContractRawInput> | void | Promise<Partial<ContractRawInput> | void>;

/** Authorize the request (`true` allows; anything else → FORBIDDEN). */
export type ContractAuthorize = (
  ctx: HttpContext
) => boolean | Promise<boolean>;

/** Map the handler result to the wire shape before output validation. */
export type ContractTransform = (result: unknown) => unknown | Promise<unknown>;

export interface ContractRequestOptions<
  TBody extends StandardSchema | undefined = StandardSchema | undefined,
  TQuery extends StandardSchema | undefined = StandardSchema | undefined,
  TParams extends StandardSchema | undefined = StandardSchema | undefined,
  THeaders extends StandardSchema | undefined = StandardSchema | undefined,
  TCookie extends StandardSchema | undefined = StandardSchema | undefined,
> {
  body?: TBody;
  query?: TQuery;
  params?: TParams;
  headers?: THeaders;
  /** Singular to match the `input` section key (`splitInput`). */
  cookie?: TCookie;
  authorize?: ContractAuthorize;
  prepare?: ContractPrepare;
}

export interface ContractResponseOptions<
  TSchema extends StandardSchema | undefined = StandardSchema | undefined,
> {
  schema?: TSchema;
  /** Default success status (applied when the handler returns a value). */
  status?: number;
  transform?: ContractTransform;
}

export interface DefineContractOptions<
  TBody extends StandardSchema | undefined = undefined,
  TQuery extends StandardSchema | undefined = undefined,
  TParams extends StandardSchema | undefined = undefined,
  THeaders extends StandardSchema | undefined = undefined,
  TCookie extends StandardSchema | undefined = undefined,
  TSchema extends StandardSchema | undefined = undefined,
> {
  request?: ContractRequestOptions<TBody, TQuery, TParams, THeaders, TCookie>;
  response?: ContractResponseOptions<TSchema>;
}

/** Standard Schema surface plus the section map `splitInput` reads. */
export interface SectionedInputSchema extends StandardSchema {
  readonly entries: Record<string, unknown>;
}

export interface Contract<
  TRequest extends ContractRequestOptions = ContractRequestOptions,
  TResponse extends ContractResponseOptions = ContractResponseOptions,
> {
  readonly request: TRequest;
  readonly response: TResponse;
  readonly input: SectionedInputSchema;
  readonly output?: StandardSchema;
}

/** Infer a section's value type (valibot `~types` exact; else the default). */
export type InferSection<S, D> = [S] extends [undefined]
  ? D
  : unknown extends S
    ? D
    : NonNullable<S> extends { readonly "~types"?: infer T }
      ? NonNullable<T> extends { readonly output: infer O }
        ? O
        : D
      : D;

/** Validated request value for a contract (untyped defaults when absent). */
export type ContractInputOf<C extends Contract> =
  C extends Contract<infer R, infer _O>
    ? R extends {
        body?: infer B;
        query?: infer Q;
        params?: infer P;
        headers?: infer H;
        cookie?: infer K;
      }
      ? {
          body: InferSection<NonNullable<B>, unknown>;
          query: InferSection<NonNullable<Q>, Record<string, unknown>>;
          params: InferSection<NonNullable<P>, Record<string, string>>;
          headers?: InferSection<H, Record<string, string | undefined>>;
          cookies?: InferSection<K, Record<string, string>>;
        }
      : HttpInput
    : HttpInput;

/** Wire response value for a contract (`unknown` when no schema). */
export type ContractOutputOf<C extends Contract> =
  C extends Contract<infer _R, infer O>
    ? O extends { schema?: infer S }
      ? InferSection<NonNullable<S>, unknown>
      : unknown
    : unknown;

type ParamName<S extends string> = S extends `${infer Name}?` ? Name : S;

/** `/:a/:b` → `{ a: string } & { b: string }` (path template params). */
export type PathParams<Path extends string> = string extends Path
  ? // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    {}
  : Path extends `${string}:${infer Rest}`
    ? Rest extends `${infer Param}/${infer Tail}`
      ? { [K in ParamName<Param>]: string } & PathParams<Tail>
      : { [K in ParamName<Rest>]: string }
    : // eslint-disable-next-line @typescript-eslint/no-empty-object-type
      {};

/** Template params merged under an explicit `params` schema (schema wins). */
export type MergedParams<C extends Contract, P extends string> =
  C extends Contract<
    { params?: infer Declared extends StandardSchema | undefined },
    ContractResponseOptions
  >
    ? [Declared] extends [undefined]
      ? keyof PathParams<P> extends never
        ? Record<string, string>
        : PathParams<P>
      : Omit<PathParams<P>, keyof ContractInputOf<C>["params"]> &
          ContractInputOf<C>["params"]
    : Record<string, string>;

/** Handler context for a contract route: typed `input` + `params`. */
export type ContractContext<
  C extends Contract,
  P extends string = string,
> = Omit<HttpContext, "input" | "params"> & {
  input: Omit<ContractInputOf<C>, "params"> & {
    params: MergedParams<C, P>;
  };
  params: MergedParams<C, P>;
};

/** Inline route options carrying a contract (typed handler). */
export interface ContractRouteOptions<
  C extends Contract,
  P extends string,
> extends Omit<RouteOptions, "handler" | "contract"> {
  contract: C;
  handler: (ctx: ContractContext<C, P>) => unknown;
}

/** Reusable contract route (path-template params unavailable here). */
export interface DefineContractRouteOptions<C extends Contract> extends Omit<
  RouteOptions,
  "handler" | "contract"
> {
  contract: C;
  handler: (ctx: ContractContext<C, string>) => unknown;
}

type SectionIssue = { message: string; path?: unknown };

function issuePath(path: unknown): PropertyKey[] {
  if (!Array.isArray(path)) return [];
  const out: PropertyKey[] = [];
  for (const segment of path) {
    if (typeof segment === "object" && segment !== null && "key" in segment) {
      out.push((segment as { key: PropertyKey }).key);
    } else if (
      typeof segment === "string" ||
      typeof segment === "number" ||
      typeof segment === "symbol"
    ) {
      out.push(segment);
    }
  }
  return out;
}

/** Validate a sectioned `{ body, query, … }` value part by part. */
function validateSections(
  entries: Record<string, unknown>,
  value: unknown
): { value: unknown } | { issues: SectionIssue[] } {
  if (typeof value !== "object" || value === null) {
    return { issues: [{ message: "Invalid input", path: [] }] };
  }
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [part, schema] of Object.entries(entries)) {
    const standard = (
      schema as { "~standard"?: { validate(v: unknown): unknown } }
    )["~standard"];
    if (standard === undefined || typeof standard.validate !== "function") {
      throw new Error(
        `contract request "${part}" is not a Standard Schema (valibot/zod)`
      );
    }
    const result = standard.validate(source[part]) as
      { value: unknown } | { issues: SectionIssue[] };
    if ("issues" in result) {
      return {
        issues: result.issues.map((issue) => ({
          message: issue.message,
          path: [part, ...issuePath(issue.path)],
        })),
      };
    }
    out[part] = (result as { value: unknown }).value;
  }
  return { value: out };
}

function entriesOf(request: ContractRequestOptions): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  if (request.body !== undefined) entries.body = request.body;
  if (request.query !== undefined) entries.query = request.query;
  if (request.params !== undefined) entries.params = request.params;
  if (request.headers !== undefined) entries.headers = request.headers;
  if (request.cookie !== undefined) entries.cookie = request.cookie;
  return entries;
}

/** Declare a reusable request/response contract for routes. */
export function defineContract<
  TBody extends StandardSchema | undefined = undefined,
  TQuery extends StandardSchema | undefined = undefined,
  TParams extends StandardSchema | undefined = undefined,
  THeaders extends StandardSchema | undefined = undefined,
  TCookie extends StandardSchema | undefined = undefined,
  TSchema extends StandardSchema | undefined = undefined,
>(
  options: DefineContractOptions<
    TBody,
    TQuery,
    TParams,
    THeaders,
    TCookie,
    TSchema
  > = {}
): Contract<
  ContractRequestOptions<TBody, TQuery, TParams, THeaders, TCookie>,
  ContractResponseOptions<TSchema>
> {
  const request = (options.request ?? {}) as ContractRequestOptions<
    TBody,
    TQuery,
    TParams,
    THeaders,
    TCookie
  >;
  const response = (options.response ?? {}) as ContractResponseOptions<TSchema>;
  if (
    response.status !== undefined &&
    (!Number.isInteger(response.status) ||
      response.status < 200 ||
      response.status > 599)
  ) {
    throw new Error(
      `contract response status must be an integer 200–599 (got ${response.status})`
    );
  }
  const entries = entriesOf(request);
  const input: SectionedInputSchema = {
    entries,
    "~standard": {
      version: 1,
      vendor: "kwiva-contract",
      validate: (value: unknown) => validateSections(entries, value),
    },
  };
  return {
    request,
    response,
    input,
    ...(response.schema !== undefined ? { output: response.schema } : {}),
  };
}
