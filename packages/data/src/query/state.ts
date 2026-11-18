// Shared query-state helpers — one home for driver-value coercion, Postgres
// error-code extraction, and state cloning (DRY: builder + instances).

import type { BoundModel } from "../model/define-model";
import type { QueryState } from "./compiler";

/** The protected slots every `QueryBuilder` carries. */
export interface BuilderInternals {
  state: QueryState;
  bound: BoundModel;
}

export function stateOf(target: object): QueryState {
  return (target as unknown as BuilderInternals).state;
}

export function modelOf(target: object): BoundModel {
  return (target as unknown as BuilderInternals).bound;
}

export function setState(target: object, state: QueryState): void {
  (target as unknown as BuilderInternals).state = state;
}

/** Coerce a JS value to its driver representation (JSON encoded, dates/bigints passed through). */
export function toDriver(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "bigint") return value;
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return value;
}

/** Postgres error code through Kwiva/caused chains (`22P02` = bad literal). */
export function errorCodeOf(error: unknown): string | undefined {
  let current: unknown = error;
  for (
    let i = 0;
    i < 5 && typeof current === "object" && current !== null;
    i++
  ) {
    const record = current as { code?: unknown; cause?: unknown };
    // Postgres codes are 5 alphanumerics; Kwiva codes (`NOT_FOUND`, …) are not.
    if (typeof record.code === "string" && /^[0-9A-Z]{5}$/.test(record.code))
      return record.code;
    current = record.cause;
  }
  return undefined;
}

/** Shallow-copy a query state, preserving only defined optional fields. */
export function cloneState(state: QueryState): QueryState {
  return {
    wheres: [...state.wheres],
    orderBys: [...state.orderBys],
    withs: [...state.withs],
    joins: [...(state.joins ?? [])],
    ...(state.limitValue !== undefined ? { limitValue: state.limitValue } : {}),
    ...(state.offsetValue !== undefined
      ? { offsetValue: state.offsetValue }
      : {}),
    ...(state.selects !== undefined ? { selects: [...state.selects] } : {}),
    ...(state.distinctFlag !== undefined
      ? { distinctFlag: state.distinctFlag }
      : {}),
    ...(state.withTrashedFlag !== undefined
      ? { withTrashedFlag: state.withTrashedFlag }
      : {}),
    ...(state.onlyTrashedFlag !== undefined
      ? { onlyTrashedFlag: state.onlyTrashedFlag }
      : {}),
    ...(state.tenantId !== undefined ? { tenantId: state.tenantId } : {}),
    ...(state.withCounts !== undefined
      ? { withCounts: [...state.withCounts] }
      : {}),
    ...(state.globalsApplied !== undefined
      ? { globalsApplied: state.globalsApplied }
      : {}),
    ...(state.globalsDisabled !== undefined
      ? { globalsDisabled: state.globalsDisabled }
      : {}),
    ...(state.search !== undefined ? { search: { ...state.search } } : {}),
  };
}
