// PostgreSQL capability model — probe the real engine, gate operations.
//
// Never emit an op we can't support and hope Postgres reports a vague SQL
// error. `requireCapability` fails first with a descriptive `KwivaError`.

import { KwivaError } from "@kwivajs/core";

import { getDatabaseConfig, getPglite, sql } from "../dialect/kysely";

import type { AnyDb } from "./runner";

/** Which driver family is underneath Kysely. */
export type DriverKind = "pglite" | "postgres";

/** Fallback applied when an op's capability is unmet, instead of erroring. */
export type CapabilityFallback = "skip" | "plain-index" | "error";

/** What an operation needs from the engine. */
export interface MigrationCapability {
  /** Minimum PostgreSQL major version. */
  readonly minMajor: number;
  /** Required extensions (must be in `pg_available_extensions`). */
  readonly extensions?: readonly string[];
  /** Drivers that cannot satisfy this op. */
  readonly unsupportedBy?: readonly DriverKind[];
  /** Fallback when unsupported (default "error"). */
  readonly fallback?: CapabilityFallback;
}

/** Probed engine facts. */
export interface EngineInfo {
  readonly kind: DriverKind;
  readonly version: string;
  readonly major: number;
  readonly versionNum: number;
  readonly availableExtensions: ReadonlySet<string>;
}

const cache = new WeakMap<object, EngineInfo>();

interface VersionRow {
  v: number;
  version_num?: number;
  version?: string;
}

function majorOf(versionNum: number, version: string): number {
  if (versionNum >= 10000) return Math.floor(versionNum / 10000);
  const match = version.match(/^(\d+)/);
  return match ? Number(match[1]) : 0;
}

/** Probe `server_version`, `server_version_num`, `pg_available_extensions`. */
export async function probeCapabilities(
  db: AnyDb,
  kind?: DriverKind
): Promise<EngineInfo> {
  const cached = cache.get(db);
  if (cached !== undefined) return cached;
  const extRows = (await db
    .selectFrom("pg_available_extensions" as never)
    .select("name" as never)
    .execute()) as Array<{ name: string }>;
  const versionRow = (await db
    .selectNoFrom(sql`current_setting('server_version') as version` as never)
    .execute()) as Array<{ version: string }>;
  const numRow = (await db
    .selectNoFrom(sql`current_setting('server_version_num')::int as v` as never)
    .execute()) as Array<VersionRow>;
  const version = versionRow[0]?.version ?? "";
  const versionNum = numRow[0]?.v ?? 0;
  const configured = getDatabaseConfig()?.driver;
  const info: EngineInfo = {
    kind:
      kind ??
      (configured === "postgres"
        ? "postgres"
        : configured === "pglite"
          ? "pglite"
          : getPglite() !== undefined
            ? "pglite"
            : "postgres"),
    version,
    major: majorOf(versionNum, version),
    versionNum,
    availableExtensions: new Set(extRows.map((r) => r.name)),
  };
  cache.set(db, info);
  return info;
}

/** What the executor should do with an op after probing. */
export type CapabilityDecision = "run" | "skip" | "fallback";

/** Fail with a descriptive `KwivaError` when `cap` is unmet. */
export function requireCapability(
  engine: EngineInfo,
  cap: MigrationCapability,
  op: string
): CapabilityDecision {
  const reasons: string[] = [];
  if (engine.major < cap.minMajor) {
    reasons.push(
      `requires PostgreSQL ${cap.minMajor}, found ${engine.version || engine.major}`
    );
  }
  for (const ext of cap.extensions ?? []) {
    if (!engine.availableExtensions.has(ext)) {
      reasons.push(
        `requires extension "${ext}", not available (have: ${[...engine.availableExtensions].sort().join(", ") || "none"})`
      );
    }
  }
  if (cap.unsupportedBy?.includes(engine.kind)) {
    reasons.push(`not supported on ${engine.kind}`);
  }
  if (reasons.length === 0) return "run";
  const fallback = cap.fallback ?? "error";
  if (fallback === "skip") return "skip";
  if (fallback === "plain-index") return "fallback";
  throw new KwivaError("CAPABILITY", `${op} ${reasons.join("; ")}`);
}
