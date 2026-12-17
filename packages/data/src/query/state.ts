// Shared query-state helpers — one home for driver-value coercion, Postgres
// error-code extraction, and state cloning (DRY: builder + instances).

import type { FieldKind } from "@kwivajs/core";

import type { BoundModel } from "../model/define-model";
import type { QueryState } from "./compiler";
import { pgErrorCode } from "../dialect/kysely";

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

/**
 * Coerce a JS value to its driver representation.
 *
 * Dates and bigints pass through. Objects/arrays bind natively for `json`
 * columns (Bun and PGlite both serialize them as JSON; pre-stringifying
 * double-encodes on Bun); for every other column kind they are JSON text, as
 * before (a text column would otherwise receive "[object Object]").
 */
export function toDriver(value: unknown, kind?: FieldKind): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "bigint") return value;
  if (kind === "json") return value;
  // pgvector's text input is `[1,2,3]`; bind the JSON form, never a JS array.
  if (kind === "vector")
    return Array.isArray(value) ? JSON.stringify(value) : value;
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
    const code = pgErrorCode(current);
    if (code !== undefined) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Shallow-copy a query state, preserving only defined optional fields. */
export function cloneState(state: QueryState): QueryState {
  return {
    wheres: [...state.wheres],
    orderBys: [...state.orderBys],
    withs: state.withs.map((spec) => ({ ...spec })),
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
    ...(state.nearest !== undefined
      ? {
          nearest: {
            ...state.nearest,
            embedding: [...state.nearest.embedding],
          },
        }
      : {}),
    ...(state.distanceSelects !== undefined
      ? {
          distanceSelects: state.distanceSelects.map((item) => ({
            ...item,
            embedding: [...item.embedding],
          })),
        }
      : {}),
    ...(state.lockMode !== undefined ? { lockMode: state.lockMode } : {}),
    ...(state.groupBys !== undefined
      ? { groupBys: state.groupBys.map((item) => ({ ...item })) }
      : {}),
    ...(state.havings !== undefined ? { havings: [...state.havings] } : {}),
    ...(state.unions !== undefined
      ? { unions: state.unions.map((item) => ({ ...item })) }
      : {}),
    ...(state.ctes !== undefined
      ? { ctes: state.ctes.map((item) => ({ ...item })) }
      : {}),
    ...(state.windows !== undefined
      ? { windows: state.windows.map((item) => ({ ...item })) }
      : {}),
  };
}
