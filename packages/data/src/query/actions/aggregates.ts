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
  min<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<NumericResult | null>;
  max<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<NumericResult | null>;
  sum<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>
  ): Promise<NumericResult | null>;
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
        lockMode: undefined,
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

  async min(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<NumericResult | null> {
    return aggregate(this, "min", fieldKey(modelOf(this), ref).key);
  },

  async max(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<NumericResult | null> {
    return aggregate(this, "max", fieldKey(modelOf(this), ref).key);
  },

  async sum(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<NumericResult | null> {
    return aggregate(this, "sum", fieldKey(modelOf(this), ref).key);
  },

  async avg(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<number | null> {
    const value = await aggregate(
      this,
      "avg",
      fieldKey(modelOf(this), ref).key
    );
    return value === null ? null : Number(value);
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
      }).execute()) as Array<Record<string, unknown>>;
      return rows.map((row) => row[column]);
    });
  },

  async value(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>
  ): Promise<unknown> {
    const rows = await this.clone().limit(1).pluck(ref);
    return (rows[0] as unknown) ?? null;
  },
};

async function aggregate(
  qb: QueryBuilder<any>,
  fn: "min" | "max" | "sum" | "avg",
  field: string
): Promise<NumericResult | null> {
  const binding = resolveBinding(modelOf(qb));
  const column = binding.columns.get(field) ?? field;
  return executeMapped(async () => {
    const row = (await compileSelect(getDb(), binding, {
      ...scopedState(binding, stateOf(qb)),
      selects: [],
      orderBys: [],
      limitValue: undefined,
      offsetValue: undefined,
      lockMode: undefined,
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
    // avg is fractional; the others keep int8 precision beyond 2^53.
    return fn === "avg" ? Number(row.v) : numericResult(row.v);
  });
}

/** A numeric driver value: safe integers as numbers, large integers as bigint. */
export type NumericResult = number | bigint;

function numericResult(value: string | number | bigint): NumericResult {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return value;
  if (/^-?\d+$/.test(value)) {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : BigInt(value);
  }
  return Number(value);
}
