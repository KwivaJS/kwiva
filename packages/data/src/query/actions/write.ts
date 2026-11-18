// Write actions — bulk `update`/`delete`/`forceDelete`/`restore` + `increment`.

import type { InputOf, RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { getDb } from "../../runtime";
import { filterInput } from "../../model/instance";
import { sql } from "../../dialect/kysely";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import { compileWriteBase, executeMapped, resolveBinding } from "../compiler";
import { scopedState } from "../globals";
import { fieldKey } from "../naming";
import { modelOf, stateOf, toDriver } from "../state";

export interface WriteMethods<F extends FieldsRecord, R = RowOf<F>> {
  update(values: Partial<InputOf<F>>): Promise<number>;
  delete(): Promise<number>;
  forceDelete(): Promise<number>;
  restore(): Promise<number>;
  increment<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    amount?: number
  ): Promise<number>;
  decrement<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    amount?: number
  ): Promise<number>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const writeMethods: WriteMethods<any> = {
  async update(
    this: QueryBuilder<any>,
    values: Partial<InputOf<any>>
  ): Promise<number> {
    const bound = modelOf(this);
    const binding = resolveBinding(bound);
    return executeMapped(async () => {
      const filtered = filterInput(bound, values as Record<string, unknown>);
      if (bound.ir.options.timestamps) filtered["updatedAt"] = new Date();
      const set: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(filtered)) {
        const column = binding.columns.get(key);
        if (column !== undefined) set[column] = toDriver(value);
      }
      if (Object.keys(set).length === 0) return 0;
      // Count via RETURNING (driver affected-row counts are unreliable).
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        scopedState(binding, stateOf(this)),
        "update"
      )
        .set(set)
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  },

  async delete(this: QueryBuilder<any>): Promise<number> {
    const bound = modelOf(this);
    const state = stateOf(this);
    const binding = resolveBinding(bound);
    return executeMapped(async () => {
      if (
        binding.softDeleteColumn !== undefined &&
        state.onlyTrashedFlag !== true
      ) {
        const rows = (await compileWriteBase(
          getDb(),
          binding,
          scopedState(binding, state),
          "update"
        )
          .set({ [binding.softDeleteColumn]: new Date() })
          .returning(binding.pkColumn)
          .execute()) as unknown[];
        return rows.length;
      }
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        scopedState(binding, state),
        "delete"
      )
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  },

  async forceDelete(this: QueryBuilder<any>): Promise<number> {
    const binding = resolveBinding(modelOf(this));
    return executeMapped(async () => {
      // Bypass the soft-delete scope: force-deleting trashed rows must work.
      const state = { ...stateOf(this), withTrashedFlag: true };
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        scopedState(binding, state),
        "delete"
      )
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  },

  async restore(this: QueryBuilder<any>): Promise<number> {
    const binding = resolveBinding(modelOf(this));
    if (binding.softDeleteColumn === undefined) return 0;
    return executeMapped(async () => {
      // Bypass the soft-delete scope: trashed rows are the target.
      const state = { ...stateOf(this), withTrashedFlag: true };
      const rows = (await compileWriteBase(
        getDb(),
        binding,
        scopedState(binding, state),
        "update"
      )
        .set({ [binding.softDeleteColumn as string]: null })
        .returning(binding.pkColumn)
        .execute()) as unknown[];
      return rows.length;
    });
  },

  async increment(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>,
    amount = 1
  ): Promise<number> {
    return adjust(this, ref, amount);
  },

  async decrement(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>,
    amount = 1
  ): Promise<number> {
    return adjust(this, ref, -amount);
  },
};

async function adjust(
  qb: QueryBuilder<any>,
  ref: FieldRefArg<any>,
  amount: number
): Promise<number> {
  const bound = modelOf(qb);
  const binding = resolveBinding(bound);
  const { key, raw } = fieldKey(bound, ref);
  const column = raw ? key : (binding.columns.get(key) ?? key);
  return executeMapped(async () => {
    const rows = (await compileWriteBase(
      getDb(),
      binding,
      scopedState(binding, stateOf(qb)),
      "update"
    )
      .set({ [column]: sql`${sql.ref(column)} + ${amount}` })
      .returning(binding.pkColumn)
      .execute()) as unknown[];
    return rows.length;
  });
}
