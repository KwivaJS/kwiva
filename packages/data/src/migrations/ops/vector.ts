// pgvector migration helpers (ADR-0144) — a guarded `extension("vector")`
// alias and `vectorIndex(...)` sugar over `createIndex` that picks the
// operator class matching a distance metric.

import { KwivaError } from "@kwivajs/core";

import type { CreateExtensionOptions } from "./extensions";
import { createExtension } from "./extensions";
import type { OpBuildContext } from "./context";
import { createIndex } from "./indexes";

/** Distance metric supported by pgvector indexes and queries. */
export type VectorMetric = "cosine" | "l2" | "ip";

/** pgvector operator class per metric (shared by HNSW and IVFFlat). */
export const VECTOR_OPCLASS: Record<VectorMetric, string> = {
  cosine: "vector_cosine_ops",
  l2: "vector_l2_ops",
  ip: "vector_ip_ops",
};

/** Options accepted by `db.vectorIndex(...)`. */
export interface VectorIndexOptions {
  /** Index algorithm; default `"hnsw"`. */
  readonly type?: "hnsw" | "ivfflat";
  /** Distance metric; default `"cosine"`. */
  readonly metric?: VectorMetric;
  readonly name?: string;
  readonly concurrently?: boolean;
  readonly where?: string;
}

/**
 * `CREATE EXTENSION` guard: `db.extension("vector")` before a vector column
 * or index. Availability is probed first (capability model).
 */
export function extension(
  ctx: OpBuildContext,
  name: string,
  options: CreateExtensionOptions = {}
): void {
  createExtension(ctx, name, options);
}

/**
 * HNSW/IVFFlat index over one vector column with the metric's operator class:
 * `create index … using hnsw ("embedding" vector_cosine_ops)`.
 */
export function vectorIndex(
  ctx: OpBuildContext,
  table: string,
  column: string,
  options: VectorIndexOptions = {}
): void {
  if (column === "") {
    throw new KwivaError("MIGRATION", "vectorIndex requires a column");
  }
  createIndex(ctx, table, [column], {
    using: options.type ?? "hnsw",
    opclass: VECTOR_OPCLASS[options.metric ?? "cosine"],
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.concurrently !== undefined
      ? { concurrently: options.concurrently }
      : {}),
    ...(options.where !== undefined ? { where: options.where } : {}),
  });
}
