// Where clauses — `where`, `orWhere`, `whereIn`/`whereNotIn`,
// `whereNull`/`whereNotNull`, `whereBetween`, `whereLike`, `whereRecord`.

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
    if (Array.isArray(ref)) {
      stateOf(this).wheres.push(...parseFlatArray(ref));
      return this;
    }
    if (
      typeof ref === "function" &&
      tryFieldKey(ref as unknown as (f: Record<string, string>) => unknown) ===
        undefined
    ) {
      const sub = new QueryBuilder<any>(modelOf(this));
      (ref as (q: QueryBuilder<any>) => void)(sub);
      stateOf(this).wheres.push({
        kind: "group",
        connector: "and",
        nodes: stateOf(sub).wheres,
      });
      return this;
    }
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    if (typeof opOrValue === "function") {
      const sub = new SubQuery();
      (opOrValue as (q: SubQuery) => void)(sub);
      stateOf(this).wheres.push({
        kind: "subquery",
        field: key,
        op: value as string,
        sub: sub.toSubSelect(),
        raw,
      });
      return this;
    }
    if (value === undefined) {
      stateOf(this).wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value: opOrValue,
        raw,
      });
    } else {
      stateOf(this).wheres.push({
        kind: "basic",
        field: key,
        op: opOrValue as string,
        value,
        raw,
      });
    }
    return this;
  },

  whereRecord(this: QueryBuilder<any>, record: Record<string, unknown>): any {
    for (const [key, value] of Object.entries(record)) {
      stateOf(this).wheres.push({
        kind: "basic",
        field: key,
        op: "=",
        value,
        raw: false,
      });
    }
    return this;
  },

  orWhere(
    this: QueryBuilder<any>,
    ref: any,
    opOrValue: unknown,
    value?: unknown
  ): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    const node: WhereNode =
      value === undefined
        ? { kind: "basic", field: key, op: "=", value: opOrValue, raw }
        : { kind: "basic", field: key, op: opOrValue as string, value, raw };
    stateOf(this).wheres.push({ kind: "bool", connector: "or", node });
    return this;
  },

  whereIn(this: QueryBuilder<any>, ref: any, values: any[]): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({
      kind: "in",
      field: key,
      values,
      negate: false,
      raw,
    });
    return this;
  },

  whereNotIn(this: QueryBuilder<any>, ref: any, values: any[]): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({
      kind: "in",
      field: key,
      values,
      negate: true,
      raw,
    });
    return this;
  },

  whereNull(this: QueryBuilder<any>, ref: any): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({ kind: "null", field: key, negate: false, raw });
    return this;
  },

  whereNotNull(this: QueryBuilder<any>, ref: any): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({ kind: "null", field: key, negate: true, raw });
    return this;
  },

  whereBetween(this: QueryBuilder<any>, ref: any, range: any[]): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({
      kind: "between",
      field: key,
      from: range[0],
      to: range[1],
      raw,
    });
    return this;
  },

  whereLike(this: QueryBuilder<any>, ref: any, pattern: string): any {
    const { key, raw } = fieldKey(modelOf(this), ref as FieldRefArg<any>);
    stateOf(this).wheres.push({
      kind: "basic",
      field: key,
      op: "ilike",
      value: pattern,
      raw,
    });
    return this;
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
