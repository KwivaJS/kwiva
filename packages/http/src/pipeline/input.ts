// Input validation — validate each declared route input part against a
// Standard Schema (valibot/zod). `splitInput` gives the per-part schemas
// (pipeline/context); this module drives them and normalizes failures into the
// VALIDATION error contract.

import { KwivaError } from "@kwivajs/core";

import { issuesToFields } from "./error-map";
import {
  cookiesOf,
  headersOf,
  paramsOf,
  splitInput,
  type EngineContextSource,
  type InputParts,
} from "./context";
import type { RouteDefinition } from "../controller/define-controller";
import type { ContractRawInput } from "../controller/define-contract";

interface PartResult {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  headers?: Record<string, string | undefined>;
  cookies?: Record<string, string>;
}

/** Validate each declared part; returns parsed values (throws VALIDATION). */
export async function validateInput(
  context: EngineContextSource,
  route: RouteDefinition,
  overrides?: Partial<ContractRawInput>,
  /** Boot-compiled sections; callers without one fall back to introspection. */
  parts?: InputParts
): Promise<PartResult> {
  const sections =
    parts ?? (route.input === undefined ? undefined : splitInput(route.input));
  const rawBody = overrides?.body ?? context.body;
  const rawQuery: Record<string, unknown> =
    overrides?.query ?? context.query ?? {};
  let body = rawBody;
  let query = rawQuery;
  let params = overrides?.params ?? paramsOf(context.params);
  let headers: Record<string, string | undefined> | undefined;
  let cookies: Record<string, string> | undefined;
  if (sections !== undefined) {
    if (sections.body !== undefined)
      body = await parsePart("body", sections.body, rawBody);
    if (sections.query !== undefined)
      query = (await parsePart("query", sections.query, rawQuery)) as Record<
        string,
        unknown
      >;
    if (sections.params !== undefined)
      params = (await parsePart("params", sections.params, params)) as Record<
        string,
        string
      >;
    if (sections.headers !== undefined)
      headers = (await parsePart(
        "headers",
        sections.headers,
        overrides?.headers ?? headersOf(context.request)
      )) as Record<string, string | undefined>;
    if (sections.cookie !== undefined)
      cookies = (await parsePart(
        "cookie",
        sections.cookie,
        overrides?.cookies ?? cookiesOf(context.request)
      )) as Record<string, string>;
  }
  return {
    params,
    query,
    body: body === undefined ? null : body,
    ...(headers !== undefined ? { headers } : {}),
    ...(cookies !== undefined ? { cookies } : {}),
  };
}

/** Validate one part against a Standard Schema; throws VALIDATION on issues. */
export async function parsePart(
  part: string,
  schema: unknown,
  value: unknown
): Promise<unknown> {
  const standard = (
    schema as { "~standard"?: { validate(v: unknown): unknown } }
  )["~standard"];
  if (standard === undefined || typeof standard.validate !== "function") {
    throw new Error(
      `route "input.${part}" is not a Standard Schema (valibot/zod)`
    );
  }
  const result = (await standard.validate(value)) as
    | { value: unknown }
    | { issues: Array<{ message: string; path?: unknown[] }> };
  if ("issues" in result) {
    throw new KwivaError("VALIDATION", `Invalid ${part}`, {
      fields: issuesToFields(result.issues as never),
    });
  }
  return (result as { value: unknown }).value;
}

/** Parse the raw JSON body when the engine hasn't (no declared body schema). */
export async function resolveBody(source: {
  request: Request;
  body: unknown;
}): Promise<unknown> {
  if (source.body !== undefined) return source.body;
  const contentType = source.request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return undefined;
  try {
    return await source.request.json();
  } catch {
    return undefined;
  }
}
