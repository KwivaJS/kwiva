// Join clauses — `join` (inner) and `leftJoin`. Immutable.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import { fieldKey } from "../naming";
import { modelOf, stateOf } from "../state";

export interface JoinMethods<F extends FieldsRecord, R = RowOf<F>> {
  join(table: string, left: FieldRefArg<F>, right: string): this;
  leftJoin(table: string, left: FieldRefArg<F>, right: string): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const joinMethods: JoinMethods<any> = {
  join(
    this: QueryBuilder<any>,
    table: string,
    left: FieldRefArg<any>,
    right: string
  ): any {
    return joinOn(this, table, "inner", left, right);
  },

  leftJoin(
    this: QueryBuilder<any>,
    table: string,
    left: FieldRefArg<any>,
    right: string
  ): any {
    return joinOn(this, table, "left", left, right);
  },
};

function joinOn(
  qb: QueryBuilder<any>,
  table: string,
  kind: "inner" | "left",
  left: FieldRefArg<any>,
  right: string
): QueryBuilder<any> {
  const out = qb.next();
  const { key, raw } = fieldKey(modelOf(out), left);
  stateOf(out).joins.push({ table, kind, left: key, leftRaw: raw, right });
  return out;
}
