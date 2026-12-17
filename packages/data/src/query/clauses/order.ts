// Ordering + pagination clauses — `orderBy`, `limit`, `offset`.
// Immutable: every method returns a new builder.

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
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref);
    stateOf(out).orderBys.push({ field: key, dir, raw });
    return out;
  },

  limit(this: QueryBuilder<any>, n: number): any {
    const out = this.next();
    stateOf(out).limitValue = n;
    return out;
  },

  offset(this: QueryBuilder<any>, n: number): any {
    const out = this.next();
    stateOf(out).offsetValue = n;
    return out;
  },
};
