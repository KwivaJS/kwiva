// Aggregate actions — `count`, `max`/`sum`/`avg`, `pluck`, `value`.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { getDb } from "../../runtime";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import { compileSelect, executeMapped, resolveBinding } from "../compiler";
import { scopedState } from "../globals";
import { fieldKey } from "../naming";
import { modelOf, stateOf } from "../state";

export interface AggregateMethods<F extends FieldsRecord, R = RowOf<F>> {
  count(): Promise<number>;
  max<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): Promise<number | null>;
  sum<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): Promise<number | null>;
  avg<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): Promise<number | null>;
  pluck<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<Array<RowOf<F>[K]>>;
  pluck(ref: string): Promise<unknown[]>;
  value<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<RowOf<F>[K] | null>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const aggregateMethods: AggregateMethods<any> = {
  async count(this: QueryBuilder<any>): Promise<number> {
    const binding = resolveBinding(modelOf(this));
    return executeMapped(async () => {
      const row = (await compileSelect(getDb(), binding, {
        ...scopedState(binding, stateOf(this)),
        selects: [],
        orderBys: [],
        limitValue: undefined,
        offsetValue: undefined,
      })
        .select(
          (eb: {
            fn: Record<string, () => { as: (n: string) => unknown }>;
          }) => {
            const apply = eb.fn["countAll"];
            if (apply === undefined)
              throw new Error('unknown aggregate "countAll"');
            return apply().as("n");
          }
        )
        .executeTakeFirstOrThrow()) as unknown as {
        n: string | number | bigint;
      };
      return Number(row.n);
    });
  },

  async max(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<number | null> {
    return aggregate(this, "max", fieldKey(modelOf(this), ref).key);
  },

  async sum(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<number | null> {
    return aggregate(this, "sum", fieldKey(modelOf(this), ref).key);
  },

  async avg(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<number | null> {
    return aggregate(this, "avg", fieldKey(modelOf(this), ref).key);
  },

  async pluck(this: QueryBuilder<any>, ref: any): Promise<any[]> {
    const bound = modelOf(this);
    const { key, raw } = fieldKey(bound, ref);
    const binding = resolveBinding(bound);
    const column = raw ? key : (binding.columns.get(key) ?? key);
    return executeMapped(async () => {
      const rows = (await compileSelect(getDb(), binding, {
        ...scopedState(binding, stateOf(this)),
        selects: [{ field: column, raw: true }],
        orderBys: [],
        limitValue: undefined,
        offsetValue: undefined,
      }).execute()) as Array<Record<string, unknown>>;
      return rows.map((row) => row[column]);
    });
  },

  async value(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<unknown> {
    const rows = await this.limit(1).pluck(ref);
    return (rows[0] as unknown) ?? null;
  },
};

async function aggregate(
  qb: QueryBuilder<any>,
  fn: "max" | "min" | "sum" | "avg",
  field: string
): Promise<number | null> {
  const binding = resolveBinding(modelOf(qb));
  const column = binding.columns.get(field) ?? field;
  return executeMapped(async () => {
    const row = (await compileSelect(getDb(), binding, {
      ...scopedState(binding, stateOf(qb)),
      selects: [],
      orderBys: [],
      limitValue: undefined,
      offsetValue: undefined,
    })
      .select(
        (eb: {
          fn: Record<string, (c: string) => { as: (n: string) => unknown }>;
        }) => {
          const apply = eb.fn[fn];
          if (apply === undefined) throw new Error(`unknown aggregate "${fn}"`);
          return apply(column).as("v");
        }
      )
      .executeTakeFirst()) as unknown as
      { v: string | number | bigint | null } | undefined;
    if (row === undefined || row.v === null) return null;
    return Number(row.v);
  });
}
