// Select clauses — `select`, `distinct`, `with`, `withTrashed`, `onlyTrashed`.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg, RelRefArg } from "../builder";
import { fieldKey, relName } from "../naming";
import { modelOf, setState, stateOf } from "../state";

export interface SelectMethods<F extends FieldsRecord, R = RowOf<F>> {
  select<K extends keyof RowOf<F>>(
    ...refs: Array<FieldRefArg<F, K>>
  ): QueryBuilder<F, Pick<RowOf<F>, K>>;
  distinct(): this;
  with(...refs: Array<RelRefArg<F>>): this;
  withTrashed(): this;
  onlyTrashed(): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const selectMethods: SelectMethods<any> = {
  select(this: QueryBuilder<any>, ...refs: any[]): any {
    const out = new QueryBuilder<any>(modelOf(this));
    setState(out, {
      ...stateOf(this),
      selects: refs.map((r) => {
        const { key, raw } = fieldKey(modelOf(this), r);
        return { field: key, raw };
      }),
    });
    return out;
  },

  distinct(this: QueryBuilder<any>): any {
    stateOf(this).distinctFlag = true;
    return this;
  },

  with(this: QueryBuilder<any>, ...refs: any[]): any {
    for (const ref of refs) stateOf(this).withs.push(relName(ref));
    return this;
  },

  withTrashed(this: QueryBuilder<any>): any {
    stateOf(this).withTrashedFlag = true;
    return this;
  },

  onlyTrashed(this: QueryBuilder<any>): any {
    stateOf(this).onlyTrashedFlag = true;
    return this;
  },
};
