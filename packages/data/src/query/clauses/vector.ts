// pgvector query clauses (ADR-0144) — `.nearest(...)` orders by distance
// (or fuses with FTS via RRF) and `.selectDistance(...)` projects it.
//
// Field refs follow the builder convention: typed callbacks
// (`f => f.embedding`) or declared field names. The target must be a
// `vector` field and the embedding must be a finite `number[]` matching the
// declared dimensions.

import { KwivaError } from "@kwivajs/core";
import type { FieldDefinition } from "@kwivajs/core";

import type { BoundModel } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import type { VectorMetric } from "../compiler";
import { fieldKey } from "../naming";
import { modelOf, stateOf } from "../state";

/** Options accepted by `.nearest(field, embedding, opts?)`. */
export interface NearestOptions {
  /** Default row cap; an explicit `.limit()` wins. */
  limit?: number;
  /** Distance metric; default `"cosine"`. */
  metric?: VectorMetric;
}

/** Options accepted by `.selectDistance(field, embedding, opts?)`. */
export interface SelectDistanceOptions {
  /** SQL alias; default `` `${field}Distance` ``. */
  as?: string;
  /** Distance metric; default `"cosine"`. */
  metric?: VectorMetric;
}

export interface VectorMethods<F extends FieldsRecord = FieldsRecord> {
  /**
   * Order by pgvector distance to `embedding`. Combined with `.search(term)`
   * it becomes hybrid retrieval: reciprocal-rank fusion of the FTS rank and
   * the vector rank (`1/(60+rank_fts) + 1/(60+rank_vec)`).
   */
  nearest(
    field: FieldRefArg<F>,
    embedding: readonly number[],
    options?: NearestOptions
  ): this;
  /** Project the distance to `embedding` as an extra column. */
  selectDistance(
    field: FieldRefArg<F>,
    embedding: readonly number[],
    options?: SelectDistanceOptions
  ): this;
}

interface VectorTarget {
  key: string;
  field: FieldDefinition;
}

/** Resolve + validate a vector field reference and its embedding. */
function vectorTarget<F extends FieldsRecord>(
  bound: BoundModel,
  ref: FieldRefArg<F>,
  embedding: readonly number[]
): VectorTarget {
  const { key } = fieldKey(bound, ref);
  const field =
    bound.ir.fields[key] ??
    Object.values(bound.ir.fields).find(
      (candidate) => candidate.column === key
    );
  if (field === undefined) {
    throw new KwivaError("VALIDATION", `unknown field "${key}"`);
  }
  if (field.kind !== "vector") {
    throw new KwivaError(
      "VALIDATION",
      `field "${key}" is not a vector field (declare it with f.vector(...))`
    );
  }
  const valid =
    embedding.length > 0 &&
    embedding.every((n) => typeof n === "number" && Number.isFinite(n));
  if (!valid) {
    throw new KwivaError(
      "VALIDATION",
      `vector "${key}" requires a non-empty embedding of finite numbers`
    );
  }
  if (field.dimensions !== undefined && embedding.length !== field.dimensions) {
    throw new KwivaError(
      "VALIDATION",
      `vector "${key}" expects ${field.dimensions} dimensions, got ${embedding.length}`
    );
  }
  return { key: field.name, field };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const vectorMethods: VectorMethods<any> = {
  nearest(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>,
    embedding: readonly number[],
    options: NearestOptions = {}
  ): any {
    const { key } = vectorTarget(modelOf(this), ref, embedding);
    const out = this.next();
    const state = stateOf(out);
    state.nearest = {
      field: key,
      embedding: [...embedding],
      metric: options.metric ?? "cosine",
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
    };
    if (options.limit !== undefined && state.limitValue === undefined) {
      state.limitValue = options.limit;
    }
    return out;
  },

  selectDistance(
    this: QueryBuilder<any>,
    ref: FieldRefArg<any>,
    embedding: readonly number[],
    options: SelectDistanceOptions = {}
  ): any {
    const { key } = vectorTarget(modelOf(this), ref, embedding);
    const out = this.next();
    const state = stateOf(out);
    (state.distanceSelects ??= []).push({
      field: key,
      embedding: [...embedding],
      metric: options.metric ?? "cosine",
      as: options.as ?? `${key}Distance`,
    });
    return out;
  },
};
