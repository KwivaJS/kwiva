// Where clauses — `where`, `orWhere`, `whereIn`/`whereNotIn`,
// `whereNull`/`whereNotNull`, `whereBetween`, `whereLike`, `whereRecord`.
//
// Every method returns a NEW builder with a cloned state (immutable chaining):
// a query value can be reused or shared across concurrent tasks safely.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import type { Operator, WhereNode } from "../compiler";
import { fieldKey, tryFieldKey } from "../naming";
import { modelOf, stateOf } from "../state";
import { SubQuery } from "../subquery";

export interface WhereMethods<F extends FieldsRecord, R = RowOf<F>> {
  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    value: RowOf<F>[K] | null
  ): this;
  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    value: unknown
  ): this;
  where<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    sub: (q: SubQuery) => void
  ): this;
  where(clauses: unknown[]): this;
  where(group: (q: QueryBuilder<F, R>) => void): this;
  whereRecord(record: Record<string, unknown>): this;
  orWhere<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    value: RowOf<F>[K] | null
  ): this;
  orWhere<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: Operator | string,
    value: unknown
  ): this;
  whereIn<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    values: Array<RowOf<F>[K]>
  ): this;
  whereNotIn<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    values: Array<RowOf<F>[K]>
  ): this;
  whereNull<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): this;
  whereNotNull<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): this;
  whereBetween<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    range: [RowOf<F>[K], RowOf<F>[K]]
  ): this;
  whereLike<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    pattern: string
  ): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const whereMethods: WhereMethods<any> = {
  where(
    this: QueryBuilder<any>,
    ref: any,
    opOrValue?: unknown,
    value?: unknown
  ): any {
    const out = this.next();
    const state = stateOf(out);
    if (Array.isArray(ref)) {
      state.wheres.push(...parseFlatArray(ref));
      return out;
    }
    if (
      typeof ref === "function" &&
      tryFieldKey(ref as unknown as (f: Record<string, string>) => unknown) ===
        undefined
    ) {
      const sub = new QueryBuilder<any>(modelOf(out)).asMutable();
      const grouped =
        ((ref as (q: QueryBuilder<any>) => unknown)(sub) as
          QueryBuilder<any> | undefined) ?? sub;
      state.wheres.push({
        kind: "group",
        connector: "and",
        nodes: stateOf(grouped).wheres,
      });
      return out;
    }
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    if (typeof opOrValue === "function") {
      const sub = new SubQuery();
      (opOrValue as (q: SubQuery) => void)(sub);
      state.wheres.push({
        kind: "subquery",
        field: key,
        op: value as string,
        sub: sub.toSubSelect(),
        raw,
      });
      return out;
    }
    if (value === undefined) {
      state.wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value: opOrValue,
        raw,
      });
    } else {
      state.wheres.push({
        kind: "basic",
        field: key,
        op: opOrValue as string,
        value,
        raw,
      });
    }
    return out;
  },

  whereRecord(this: QueryBuilder<any>, record: Record<string, unknown>): any {
    const out = this.next();
    const state = stateOf(out);
    for (const [key, value] of Object.entries(record)) {
      state.wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value,
        raw: false,
      });
    }
    return out;
  },

  orWhere(
    this: QueryBuilder<any>,
    ref: any,
    opOrValue: unknown,
    value?: unknown
  ): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    const node: WhereNode =
      value === undefined
        ? { kind: "basic", field: key, op: "=", value: opOrValue, raw }
        : { kind: "basic", field: key, op: opOrValue as string, value, raw };
    stateOf(out).wheres.push({ kind: "bool", connector: "or", node });
    return out;
  },

  whereIn(this: QueryBuilder<any>, ref: any, values: any[]): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({
      kind: "in",
      field: key,
      values,
      negate: false,
      raw,
    });
    return out;
  },

  whereNotIn(this: QueryBuilder<any>, ref: any, values: any[]): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({
      kind: "in",
      field: key,
      values,
      negate: true,
      raw,
    });
    return out;
  },

  whereNull(this: QueryBuilder<any>, ref: any): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({ kind: "null", field: key, negate: false, raw });
    return out;
  },

  whereNotNull(this: QueryBuilder<any>, ref: any): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({ kind: "null", field: key, negate: true, raw });
    return out;
  },

  whereBetween(this: QueryBuilder<any>, ref: any, range: any[]): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({
      kind: "between",
      field: key,
      from: range[0],
      to: range[1],
      raw,
    });
    return out;
  },

  whereLike(this: QueryBuilder<any>, ref: any, pattern: string): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref as FieldRefArg<any>);
    stateOf(out).wheres.push({
      kind: "basic",
      field: key,
      op: "ilike",
      value: pattern,
      raw,
    });
    return out;
  },
};

function parseFlatArray(clauses: unknown[]): WhereNode[] {
  const OPERATORS = new Set([
    "=",
    ">",
    "<",
    ">=",
    "<=",
    "<>",
    "!=",
    "like",
    "ilike",
  ]);
  const nodes: WhereNode[] = [];
  let i = 0;
  while (i < clauses.length) {
    const ref = clauses[i];
    if (typeof ref === "function") {
      const key = tryFieldKey(ref as (f: Record<string, string>) => unknown);
      if (key === undefined) {
        i += 1;
        continue;
      }
      const next = clauses[i + 1];
      if (typeof next === "string" && OPERATORS.has(next)) {
        nodes.push({
          kind: "basic",
          field: key,
          op: next,
          value: clauses[i + 2],
          raw: false,
        });
        i += 3;
      } else {
        nodes.push({
          kind: "basic",
          field: key,
          op: "=",
          value: next,
          raw: false,
        });
        i += 2;
      }
    } else {
      i += 1;
    }
  }
  return nodes;
}
