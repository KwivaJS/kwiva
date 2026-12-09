// Contract section validation — validate a sectioned `{ body, query, … }`
// value part by part against the declared Standard Schemas, prefixing issues
// with the section key. Consumed by `defineContract`.

import type { ContractRequestOptions } from "./define-contract";

export type SectionIssue = { message: string; path?: unknown };

export function issuePath(path: unknown): PropertyKey[] {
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
export async function validateSections(
  entries: Record<string, unknown>,
  value: unknown
): Promise<{ value: unknown } | { issues: SectionIssue[] }> {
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
    const result = (await standard.validate(source[part])) as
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

export function entriesOf(
  request: ContractRequestOptions
): Record<string, unknown> {
  const entries: Record<string, unknown> = {};
  if (request.body !== undefined) entries.body = request.body;
  if (request.query !== undefined) entries.query = request.query;
  if (request.params !== undefined) entries.params = request.params;
  if (request.headers !== undefined) entries.headers = request.headers;
  if (request.cookie !== undefined) entries.cookie = request.cookie;
  return entries;
}
