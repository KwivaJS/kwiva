// Additive REST query contract (Panel plan §7.1). Pure parser + query applier.
// The parser never injects tenant scope; the REST access layer owns that.

import { KwivaError, numeric } from "@kwiva/core";

import type { QueryBuilder } from "../query/builder";
import type { FieldsRecord } from "../model/fields";

import { adapt, COMPARISONS, escapeLike } from "./rest-query-adapter";

export type QueryOperator =
  "eq" | "gte" | "lte" | "gt" | "lt" | "ne" | "in" | "null";

/** Accepted spellings for one relation target's filterable fields. */
export interface RestRelationFields {
  /** Child field names and column spellings. */
  readonly fields: ReadonlySet<string>;
  /** Child column-name → field-name aliases. */
  readonly fieldMap?: Readonly<Record<string, string>>;
}

export interface RestQueryOptions {
  readonly fields: ReadonlySet<string>;
  /** Column-name → field-name aliases (REST accepts either spelling). */
  readonly fieldMap?: Readonly<Record<string, string>>;
  readonly relations?: ReadonlySet<string>;
  /** Per-relation target fields; a relation filter validates against these. */
  readonly relationFields?: Readonly<Record<string, RestRelationFields>>;
  readonly searchable?: boolean;
  readonly softDelete?: boolean;
  /** Declared string fields used for the ILIKE fallback when FTS is absent. */
  readonly searchFields?: ReadonlySet<string>;
  /** Field paths accepted in `filter.*` (`relation.field` for relation filters). */
  readonly allowedFilters?: ReadonlySet<string>;
  /** Field names accepted in `sort`. */
  readonly allowedSorts?: ReadonlySet<string>;
  /** Relation names accepted in `include`. */
  readonly allowedIncludes?: ReadonlySet<string>;
  /** Field names accepted in `fields`/`select`. */
  readonly allowedFields?: ReadonlySet<string>;
  readonly maxPerPage?: number;
  readonly maxInValues?: number;
  readonly maxSortKeys?: number;
}

export interface RestCondition {
  readonly field: string;
  readonly operator: QueryOperator;
  readonly value: unknown;
}

export interface RestQueryPlan {
  readonly conditions: readonly RestCondition[];
  readonly relationConditions: ReadonlyArray<{
    relation: string;
    field: string;
    operator: QueryOperator;
    value: unknown;
  }>;
  readonly sorts: ReadonlyArray<{ field: string; direction: "asc" | "desc" }>;
  readonly includes: readonly string[];
  readonly selects: readonly string[];
  readonly q?: string;
  /** Fields to search with ILIKE when the model has no FTS declaration. */
  readonly qLike?: readonly string[];
  readonly trashed?: "with" | "only";
  readonly page: number;
  readonly perPage: number;
  readonly meta: boolean;
}

const DEFAULT_MAX_PER_PAGE = 100;
const DEFAULT_MAX_IN = 100;
const DEFAULT_MAX_SORT = 3;
const OPERATORS: ReadonlySet<string> = new Set([
  "gte",
  "lte",
  "gt",
  "lt",
  "ne",
  "in",
  "null",
]);

function invalid(message: string, field?: string): never {
  throw new KwivaError(
    "VALIDATION",
    message,
    field === undefined ? {} : { fields: { [field]: [message] } }
  );
}

/** Reject a declared name the model's REST allowlist does not expose. */
function assertAllowed(
  name: string,
  allowed: ReadonlySet<string> | undefined,
  issueKey: string
): void {
  if (allowed !== undefined && !allowed.has(name)) {
    invalid(`${issueKey} is not allowed`, issueKey);
  }
}

function one(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseValue(raw: string): string | number | boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return numeric(raw) ?? raw;
}

function fieldName(
  raw: string,
  options: RestQueryOptions,
  issueKey: string,
  allowed?: ReadonlySet<string>
): string {
  const name = options.fieldMap?.[raw] ?? raw;
  if (!options.fields.has(name))
    invalid(`${issueKey} is not a field`, issueKey);
  assertAllowed(name, allowed, issueKey);
  return name;
}

function relationFieldName(
  relation: string,
  raw: string,
  options: RestQueryOptions,
  issueKey: string
): string {
  const target = options.relationFields?.[relation];
  if (target === undefined)
    invalid(`${issueKey} is not a filterable relation`, issueKey);
  const name = target.fieldMap?.[raw] ?? raw;
  if (!target.fields.has(name)) invalid(`${issueKey} is not a field`, issueKey);
  assertAllowed(`${relation}.${name}`, options.allowedFilters, issueKey);
  return name;
}

function parseFilter(
  key: string,
  raw: string | string[] | undefined,
  options: RestQueryOptions,
  plan: {
    conditions: RestCondition[];
    relationConditions: NonNullable<
      RestQueryPlan["relationConditions"]
    >[number][];
  }
): void {
  const body = key.slice("filter.".length);
  const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const bracket = /^([^[\]]+)\[(gte|lte|gt|lt|ne|in|null)\]$/.exec(body);
  const rawName = bracket?.[1] ?? body;
  const op = bracket?.[2];

  if (op !== undefined && !OPERATORS.has(op))
    invalid(`filter operator ${op} is not allowed`, key);

  const relationParts = rawName.split(".");
  const isRelation =
    relationParts.length === 2 &&
    options.relations?.has(relationParts[0] ?? "") === true;
  const name = isRelation
    ? relationFieldName(
        relationParts[0] ?? "",
        relationParts[1] ?? "",
        options,
        key
      )
    : fieldName(rawName, options, key, options.allowedFilters);

  if (isRelation) {
    if (op !== undefined && op !== "eq")
      invalid(`filter operator ${op} is not allowed on a relation`, key);
    plan.relationConditions.push({
      relation: relationParts[0] ?? "",
      field: name,
      operator: "eq",
      value: parseValue(one(values[0]) ?? ""),
    });
    return;
  }

  if (op === "null") {
    plan.conditions.push({
      field: name,
      operator: "null",
      value: one(values[0]) === "true",
    });
    return;
  }
  if (op === "in") {
    plan.conditions.push({
      field: name,
      operator: "in",
      value: parseInValues(one(values[0]) ?? "", options),
    });
    return;
  }
  if (op === undefined) {
    const parsed = values
      .flatMap((value) => value.split(","))
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .map(parseValue);
    if (parsed.length > (options.maxInValues ?? DEFAULT_MAX_IN))
      invalid("filter has too many values");
    plan.conditions.push({
      field: name,
      operator: "eq",
      value: parsed.length > 1 ? parsed : (parsed[0] ?? ""),
    });
    return;
  }
  plan.conditions.push({
    field: name,
    operator: op as QueryOperator,
    value: parseValue(one(values[0]) ?? ""),
  });
}

function parseInValues(raw: string, options: RestQueryOptions): unknown[] {
  const parts = raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (parts.length > (options.maxInValues ?? DEFAULT_MAX_IN))
    invalid("filter.in has too many values");
  return parts.map(parseValue);
}

function parseSorts(
  value: string | string[] | undefined,
  options: RestQueryOptions
): RestQueryPlan["sorts"] {
  const tokens = (one(value) ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
  if (tokens.length > (options.maxSortKeys ?? DEFAULT_MAX_SORT))
    invalid("too many sort keys", "sort");
  return tokens.map((token) => {
    const desc = token.startsWith("-");
    const name = desc ? token.slice(1) : token;
    return {
      field: fieldName(name, options, `sort.${name}`, options.allowedSorts),
      direction: desc ? ("desc" as const) : ("asc" as const),
    };
  });
}

/** Trimmed, non-empty comma-separated tokens from a repeated query value. */
function list(value: string | string[] | undefined): string[] {
  return (one(value) ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Parse a web-standard query record into an engine-free plan. */
export function parseRestQuery(
  query: Record<string, string | string[] | undefined>,
  options: RestQueryOptions
): RestQueryPlan {
  const maxPerPage = Math.max(1, options.maxPerPage ?? DEFAULT_MAX_PER_PAGE);
  const draft: {
    conditions: RestCondition[];
    relationConditions: NonNullable<
      RestQueryPlan["relationConditions"]
    >[number][];
    sorts: RestQueryPlan["sorts"] extends ReadonlyArray<infer T> ? T[] : never;
    includes: string[];
    selects: string[];
    q?: string;
    qLike?: string[];
    trashed?: "with" | "only";
    page: number;
    perPage: number;
    meta: boolean;
  } = {
    conditions: [],
    relationConditions: [],
    sorts: [],
    includes: [],
    selects: [],
    page: 1,
    perPage: Math.min(25, maxPerPage),
    meta: false,
  };

  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith("filter.")) {
      parseFilter(key, value, options, draft);
      continue;
    }
    if (key === "sort") {
      draft.sorts = [...parseSorts(value, options)];
      continue;
    }
    if (key === "q") draft.q = one(value);
    if (key === "include")
      draft.includes = list(value).filter((item) => {
        const issue = `include.${item}`;
        if (!options.relations?.has(item))
          invalid(`${issue} is not a relation`, issue);
        assertAllowed(item, options.allowedIncludes, issue);
        return true;
      });
    if (key === "fields" || key === "select")
      draft.selects = list(value).map((item) =>
        fieldName(item, options, `${key}.${item}`, options.allowedFields)
      );
    if (key === "withTrashed" && options.softDelete === true)
      draft.trashed = "with";
    if (key === "onlyTrashed" && options.softDelete === true)
      draft.trashed = "only";
    if (key === "meta") draft.meta = one(value) === "1";
    if (key === "page") draft.page = Math.max(1, Number(one(value) ?? 1) || 1);
    if (key === "perPage") {
      draft.perPage = Math.min(
        maxPerPage,
        Math.max(1, Number(one(value) ?? 25) || 25)
      );
    }
  }

  if (draft.q !== undefined && !options.searchable) {
    const fields = [...(options.searchFields ?? [])].sort();
    if (fields.length === 0) invalid("q is not supported for this model");
    draft.qLike = fields;
  }
  return draft as RestQueryPlan;
}

export interface ApplyRestQueryOptions {
  /** Apply filters only — used for `meta.total` (no sorts/select/includes). */
  readonly filtersOnly?: boolean;
}

/** Apply a parsed plan to a typed query builder. */
export function applyRestQuery<F extends FieldsRecord, R>(
  builder: QueryBuilder<F, R>,
  plan: RestQueryPlan,
  options: ApplyRestQueryOptions = {}
): QueryBuilder<F, R> {
  const target = adapt(builder);
  for (const condition of plan.conditions) {
    if (condition.operator === "eq" && Array.isArray(condition.value)) {
      const values = condition.value;
      if (values.length === 1) {
        target.where(condition.field, values[0]);
      } else if (values.length > 1) {
        target.whereGroup((inner) => {
          for (const value of values) inner.orWhere(condition.field, value);
        });
      }
    } else if (condition.operator === "eq") {
      target.where(condition.field, condition.value);
    } else if (condition.operator === "in") {
      if ((condition.value as unknown[]).length > 0)
        target.whereIn(condition.field, condition.value as unknown[]);
    } else if (condition.operator === "null") {
      if (condition.value === true) target.whereNull(condition.field);
      else target.whereNotNull(condition.field);
    } else {
      const op = COMPARISONS[condition.operator];
      if (op !== undefined)
        target.whereOp(condition.field, op, condition.value);
      else target.where(condition.field, condition.value);
    }
  }
  for (const item of plan.relationConditions) {
    target.whereHas(item.relation, (inner) =>
      inner.where(item.field, item.value)
    );
  }
  if (plan.q !== undefined) {
    if (plan.qLike !== undefined) {
      const pattern = `%${escapeLike(plan.q)}%`;
      target.whereGroup((inner) => {
        for (const field of plan.qLike ?? [])
          inner.orWhereOp(field, "ilike", pattern);
      });
    } else {
      target.search(plan.q);
    }
  }
  if (plan.trashed === "with") target.withTrashed();
  if (plan.trashed === "only") target.onlyTrashed();
  if (options.filtersOnly === true)
    return target.builder() as QueryBuilder<F, R>;
  for (const sort of plan.sorts) target.orderBy(sort.field, sort.direction);
  for (const relation of plan.includes) target.with(relation);
  if (plan.selects.length > 0) target.select(...plan.selects);
  return target.builder() as QueryBuilder<F, R>;
}
