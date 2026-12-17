// Iteration actions — `chunk`, `lazy`, `cursor` (offset/PK paging).
//
// Builders are immutable: every clause returns a new builder, so each page
// must be built from the returned value or the query never advances.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import type { InstanceRow } from "../../model/instance";
import { primaryKeyField } from "../../model/concerns/partition";
import { QueryBuilder } from "../builder";
import { cloneState, modelOf, setState, stateOf } from "../state";

export interface IterateMethods<F extends FieldsRecord, R = RowOf<F>> {
  chunk(
    size: number,
    fn: (rows: Array<InstanceRow<F, R>>) => void | Promise<void>
  ): Promise<void>;
  chunkById(
    size: number,
    fn: (rows: Array<InstanceRow<F, R>>) => void | Promise<void>
  ): Promise<void>;
  lazy(size?: number): AsyncGenerator<InstanceRow<F, R>>;
  cursor(): AsyncGenerator<InstanceRow<F, R>>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const iterateMethods: IterateMethods<any> = {
  async chunk(
    this: QueryBuilder<any>,
    size: number,
    fn: (rows: Array<InstanceRow<any>>) => void | Promise<void>
  ): Promise<void> {
    if (!Number.isInteger(size) || size < 1)
      throw new Error("chunk: size must be a positive integer");
    let offset = 0;
    for (;;) {
      const page = await cloneBuilder(this).offset(offset).limit(size).get();
      if (page.length === 0) return;
      await fn(page);
      if (page.length < size) return;
      offset += size;
    }
  },

  async chunkById(
    this: QueryBuilder<any>,
    size: number,
    fn: (rows: Array<InstanceRow<any>>) => void | Promise<void>
  ): Promise<void> {
    if (!Number.isInteger(size) || size < 1)
      throw new Error("chunkById: size must be a positive integer");
    const pk = primaryKeyField(modelOf(this).ir);
    let last: unknown = undefined;
    for (;;) {
      let page = cloneBuilder(this);
      if (last !== undefined)
        page = page.where(pk as never, ">", last as never);
      const batch = await page
        .orderBy(pk as never, "asc")
        .limit(size)
        .get();
      if (batch.length === 0) return;
      await fn(batch);
      if (batch.length < size) return;
      last = (batch[batch.length - 1] as unknown as Record<string, unknown>)[
        pk
      ];
    }
  },

  async *lazy(
    this: QueryBuilder<any>,
    size = 100
  ): AsyncGenerator<InstanceRow<any>> {
    let offset = 0;
    for (;;) {
      const page = await cloneBuilder(this).offset(offset).limit(size).get();
      if (page.length === 0) return;
      for (const row of page) yield row;
      if (page.length < size) return;
      offset += size;
    }
  },

  async *cursor(this: QueryBuilder<any>): AsyncGenerator<InstanceRow<any>> {
    const pk = primaryKeyField(modelOf(this).ir);
    let last: unknown = undefined;
    for (;;) {
      let page = cloneBuilder(this);
      if (last !== undefined)
        page = page.where(pk as never, ">", last as never);
      const batch = await page
        .orderBy(pk as never, "asc")
        .limit(100)
        .get();
      if (batch.length === 0) return;
      for (const row of batch) {
        yield row;
        last = (row as unknown as Record<string, unknown>)[pk];
      }
      if (batch.length < 100) return;
    }
  },
};

function cloneBuilder(qb: QueryBuilder<any>): QueryBuilder<any> {
  const out = new QueryBuilder<any>(modelOf(qb));
  setState(out, cloneState(stateOf(qb)));
  return out;
}
