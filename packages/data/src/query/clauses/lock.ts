// Row-locking clauses — `forUpdate` / `forShare` (Postgres `FOR UPDATE` /
// `FOR SHARE`). Meaningful inside a transaction; the grammar applies them to
// the compiled select.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import { stateOf } from "../state";

export interface LockMethods<F extends FieldsRecord, R = RowOf<F>> {
  /** Lock the selected rows for update (`FOR UPDATE`). */
  forUpdate(): this;
  /** Lock the selected rows for share (`FOR SHARE`). */
  forShare(): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const lockMethods: LockMethods<any> = {
  forUpdate(this: QueryBuilder<any>): any {
    const out = this.next();
    stateOf(out).lockMode = "update";
    return out;
  },

  forShare(this: QueryBuilder<any>): any {
    const out = this.next();
    stateOf(out).lockMode = "share";
    return out;
  },
};
