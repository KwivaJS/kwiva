// Additive REST query contract (Panel plan §7.1) — the applier half.
// The parser lives in `parse-rest-query.ts`; this module only maps a parsed
// plan onto a typed query builder.

import type { QueryBuilder } from "../query/builder";
import type { FieldsRecord } from "../model/fields";

import type { RestQueryPlan } from "./parse-rest-query";
import { adapt, COMPARISONS, escapeLike } from "./rest-query-adapter";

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
