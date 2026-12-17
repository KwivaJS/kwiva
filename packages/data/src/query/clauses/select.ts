// Select clauses — `select`, `distinct`, `with`, `withTrashed`, `onlyTrashed`.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { captureSubFilter } from "../../relations/constraints";
import { pathTarget } from "../../relations/shared";
import { QueryBuilder } from "../builder";
import type { FieldRefArg, RelRefArg } from "../builder";
import { fieldKey, relName } from "../naming";
import { cloneState, modelOf, setState, stateOf } from "../state";

/** Per-relation eager-load constraint: `.with("comments", q => q.where(…))`. */
export type WithConstraint = (query: QueryBuilder<any, any>) => void;

export interface SelectMethods<F extends FieldsRecord, R = RowOf<F>> {
  select<K extends keyof RowOf<F>>(
    ...refs: Array<FieldRefArg<F, K>>
  ): QueryBuilder<F, Pick<RowOf<F>, K>>;
  distinct(): this;
  with(rel: string, constraint: WithConstraint): this;
  with(...refs: Array<RelRefArg<F>>): this;
  withTrashed(): this;
  onlyTrashed(): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const selectMethods: SelectMethods<any> = {
  select(this: QueryBuilder<any>, ...refs: any[]): any {
    const out = new QueryBuilder<any>(modelOf(this));
    setState(out, {
      ...cloneState(stateOf(this)),
      selects: refs.map((r) => {
        const { key, raw } = fieldKey(modelOf(this), r);
        return { field: key, raw };
      }),
    });
    return out;
  },

  distinct(this: QueryBuilder<any>): any {
    const out = this.next();
    stateOf(out).distinctFlag = true;
    return out;
  },

  with(this: QueryBuilder<any>, ...args: any[]): any {
    const bound = modelOf(this);
    const out = this.next();
    const state = stateOf(out);
    for (let i = 0; i < args.length; i++) {
      const ref = args[i];
      const next = args[i + 1];
      if (typeof next === "function" && isConstraint(next)) {
        const path = relName(ref);
        const target = pathTarget(bound, path);
        const child = new QueryBuilder<any>(target).asMutable();
        const constrained =
          (next(child) as QueryBuilder<any> | undefined) ?? child;
        state.withs.push({
          path,
          filter: captureSubFilter(target, stateOf(constrained)),
        });
        i++;
      } else {
        state.withs.push({ path: relName(ref) });
      }
    }
    return out;
  },

  withTrashed(this: QueryBuilder<any>): any {
    const out = this.next();
    stateOf(out).withTrashedFlag = true;
    return out;
  },

  onlyTrashed(this: QueryBuilder<any>): any {
    const out = this.next();
    stateOf(out).onlyTrashedFlag = true;
    return out;
  },
};

/**
 * Distinguish a constraint callback from a relation-name callback by probing
 * it with the relation-name proxy: relation refs return a string, constraints
 * call builder methods (which throw on the proxy).
 */
function isConstraint(fn: (arg: any) => unknown): boolean {
  try {
    const proxy = new Proxy({}, { get: (_, p) => p as string });
    return typeof fn(proxy) !== "string";
  } catch {
    return true;
  }
}
