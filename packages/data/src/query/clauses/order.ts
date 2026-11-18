// Ordering + pagination clauses — `orderBy`, `limit`, `offset`.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import { fieldKey } from "../naming";
import { modelOf, stateOf } from "../state";

export interface OrderMethods<F extends FieldsRecord, R = RowOf<F>> {
  orderBy<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    dir?: "asc" | "desc"
  ): this;
  limit(n: number): this;
  offset(n: number): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const orderMethods: OrderMethods<any> = {
  orderBy(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>,
    dir: "asc" | "desc" = "asc"
  ): any {
    const { key, raw } = fieldKey(modelOf(this), ref);
    stateOf(this).orderBys.push({ field: key, dir, raw });
    return this;
  },

  limit(this: QueryBuilder<any>, n: number): any {
    stateOf(this).limitValue = n;
    return this;
  },

  offset(this: QueryBuilder<any>, n: number): any {
    stateOf(this).offsetValue = n;
    return this;
  },
};
