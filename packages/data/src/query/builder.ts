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
import { lockMethods, type LockMethods } from "./clauses/lock";
import { advancedMethods, type AdvancedMethods } from "./clauses/advanced";
import { orderMethods, type OrderMethods } from "./clauses/order";
import { searchMethods, type SearchMethods } from "./clauses/search";
import { selectMethods, type SelectMethods } from "./clauses/select";
import { vectorMethods, type VectorMethods } from "./clauses/vector";
import { whereMethods, type WhereMethods } from "./clauses/where";

export type { SearchOptions } from "./clauses/search";
export type {
  NearestOptions,
  SelectDistanceOptions,
  VectorMethods,
} from "./clauses/vector";
import { emptyState, type QueryState } from "./compiler";
import { cloneState } from "./state";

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
  protected attachedScopes:
    Record<string, (...args: any[]) => unknown> | undefined;
  /**
   * Callback drafts mutate in place so Eloquent-style block callbacks
   * (`q => { q.where(...); q.where(...) }`) keep working. Ordinary query
   * values are immutable.
   */
  protected mutable = false;

  constructor(protected bound: BoundModel) {}

  /** Internal: mark this builder as a callback draft. */
  asMutable(): this {
    this.mutable = true;
    return this;
  }

  /** Internal: the builder a clause should write to (draft or a clone). */
  next(): this {
    return this.mutable ? this : (this.clone() as this);
  }

  /** Internal: set the tenant scope (services pass `ctx.tenant.id`). */
  tenant(id: string): this {
    const out = this.next();
    out.state.tenantId = id;
    return out;
  }

  /** Detached copy: same model and scopes, cloned state. */
  clone(): QueryBuilder<F, R> {
    const out = new QueryBuilder<F, R>(this.bound);
    out.state = cloneState(this.state);
    if (this.attachedScopes !== undefined) out.withScopes(this.attachedScopes);
    return out;
  }

  /** Skip every global scope for this query. */
  withoutGlobalScopes(): this {
    const out = this.next();
    out.state.globalsDisabled = true;
    return out;
  }

  /** Internal: apply a named scope. */
  scope(name: string, ...args: any[]): this {
    const draft = this.clone().asMutable();
    const fn = draft.bound.scopes[name];
    if (fn === undefined) throw new Error(`unknown scope "${name}"`);
    const result = (fn as (...a: unknown[]) => unknown)(draft, ...args);
    const final = (result ?? draft) as QueryBuilder<F, R>;
    return final.clone() as this;
  }

  /** Internal: attach sibling scope methods for scope-first chaining. */
  withScopes(scopes: Record<string, (...args: any[]) => unknown>): this {
    this.attachedScopes = scopes;
    const out = this as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const [name, fn] of Object.entries(scopes)) {
      out[name] = (...args: unknown[]) => {
        const draft = (out as unknown as QueryBuilder<any>).clone().asMutable();
        const result = (fn as (...a: unknown[]) => unknown)(draft, ...args);
        return ((result ?? draft) as QueryBuilder<any>).clone();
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
    LockMethods<F, R>,
    AdvancedMethods<F, R>,
    SelectMethods<F, R>,
    OrderMethods<F, R>,
    SearchMethods,
    VectorMethods<F>,
    ReadMethods<F, R>,
    WriteMethods<F, R>,
    AggregateMethods<F, R>,
    IterateMethods<F, R>,
    RelationQueryMethods<F, R> {}

Object.assign(
  QueryBuilder.prototype,
  whereMethods,
  joinMethods,
  lockMethods,
  advancedMethods,
  selectMethods,
  orderMethods,
  searchMethods,
  vectorMethods,
  readMethods,
  writeMethods,
  aggregateMethods,
  iterateMethods,
  relationQueryMethods
);
