// Fluent typed query builder — the Eloquent-style surface on every model
// (10-database.md#query-builder). Field refs are callbacks (`f => f.title`,
// typed by the row) or raw column strings (snake_case, passed through).
// Callbacks extract via proxy; strings are always raw columns.
//
// This module owns the class shell (state, tenant/scope wiring, chaining
// identity) and merges the fluent surface from `clauses/` + `actions/` onto
// `QueryBuilder.prototype`. SubQuery lives in `subquery.ts`.

import type { BoundModel } from "../model/define-model";
import type { FieldsRecord } from "../model/fields";
import type { RelationNames, RowOf } from "../model/define-model";
import { aggregateMethods, type AggregateMethods } from "./actions/aggregates";
import { iterateMethods, type IterateMethods } from "./actions/iterate";
import { readMethods, type ReadMethods } from "./actions/read";
import {
  relationQueryMethods,
  type RelationQueryMethods,
} from "./actions/relations-query";
import { writeMethods, type WriteMethods } from "./actions/write";
import { joinMethods, type JoinMethods } from "./clauses/join";
import { orderMethods, type OrderMethods } from "./clauses/order";
import { searchMethods, type SearchMethods } from "./clauses/search";
import { selectMethods, type SelectMethods } from "./clauses/select";
import { whereMethods, type WhereMethods } from "./clauses/where";

export type { SearchOptions } from "./clauses/search";
import { emptyState, type QueryState } from "./compiler";

export { SubQuery } from "./subquery";

// ---------------------------------------------------------------------------
// Field-ref types
// ---------------------------------------------------------------------------

/** Field-name map for callbacks: `f => f.title` extracts `"title"`. */
export type FieldNameMap<R> = { [K in keyof R]: K };

/** A field reference: typed callback, row key, or raw column string. */
export type FieldRefArg<
  F extends FieldsRecord,
  K extends keyof RowOf<F> = keyof RowOf<F>,
> = ((fields: FieldNameMap<RowOf<F>>) => K) | K | (string & {});

/** A relation reference for `.with()`: typed callback or relation name. */
export type RelRefArg<F extends FieldsRecord> =
  | ((rels: RelationNames<F>) => string)
  | (keyof RelationNames<F> & string)
  | (string & {});

/** A builder with sibling scope methods attached (scope-first chaining). */
export type ScopedBuilder<F extends FieldsRecord, S> = QueryBuilder<
  F,
  RowOf<F>
> & {
  [K in keyof S]: (...args: any[]) => ScopedBuilder<F, S>;
};

export class QueryBuilder<F extends FieldsRecord, R = RowOf<F>> {
  protected state: QueryState = emptyState();

  constructor(protected bound: BoundModel) {}

  /** Internal: set the tenant scope (services pass `ctx.tenant.id`). */
  tenant(id: string): this {
    this.state.tenantId = id;
    return this;
  }

  /** Skip every global scope for this query. */
  withoutGlobalScopes(): this {
    this.state.globalsDisabled = true;
    return this;
  }

  /** Internal: apply a named scope. */
  scope(name: string, ...args: any[]): this {
    const fn = this.bound.scopes[name];
    if (fn === undefined) throw new Error(`unknown scope "${name}"`);
    const out = (fn as (...a: unknown[]) => unknown)(this, ...args);
    return (out ?? this) as this;
  }

  /** Internal: attach sibling scope methods for scope-first chaining. */
  withScopes(scopes: Record<string, (...args: any[]) => unknown>): this {
    const out = this as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const [name, fn] of Object.entries(scopes)) {
      out[name] = (...args: unknown[]) => {
        (fn as (...a: unknown[]) => unknown)(out, ...args);
        return out;
      };
    }
    return this;
  }
}

// The fluent surface is declared per domain and merged onto the class.
export interface QueryBuilder<F extends FieldsRecord, R = RowOf<F>>
  extends
    WhereMethods<F, R>,
    JoinMethods<F, R>,
    SelectMethods<F, R>,
    OrderMethods<F, R>,
    SearchMethods,
    ReadMethods<F, R>,
    WriteMethods<F, R>,
    AggregateMethods<F, R>,
    IterateMethods<F, R>,
    RelationQueryMethods<F, R> {}

Object.assign(
  QueryBuilder.prototype,
  whereMethods,
  joinMethods,
  selectMethods,
  orderMethods,
  searchMethods,
  readMethods,
  writeMethods,
  aggregateMethods,
  iterateMethods,
  relationQueryMethods
);
