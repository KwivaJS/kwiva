// Server runtime limits: one config section owned by @kwiva/http, resolved
// into Bun.serve options. Presets supply production-safe defaults; explicit
// values always win.

export type ServerPreset = "development" | "production" | "test";

/** Subset of Bun.serve options Kwiva exposes, plus rate-limit defaults. */
export interface ServerLimits {
  /** Bind address (Bun `hostname`). */
  hostname?: string;
  /** Maximum request body in bytes. */
  maxRequestBodySize?: number;
  /** Idle connection timeout in seconds (0 disables). */
  idleTimeout?: number;
  /** Allow several processes to bind the same port. */
  reusePort?: boolean;
  /** Bun development mode (verbose errors, no caching). */
  development?: boolean;
}

/** Defaults for the framework rate-limit middleware. */
export interface ServerRateLimitConfig {
  /** Requests allowed per window. */
  max?: number;
  /** Window length in milliseconds. */
  windowMs?: number;
}

/** The `server` config section (`src/config/server.ts`). */
export interface ServerConfig extends ServerLimits {
  preset?: ServerPreset;
  /** Default listen port (CLI `--port` wins). */
  port?: number;
  /** Honour proxy headers when deriving `ctx.ip` (default false). */
  trustProxy?: boolean;
  rateLimit?: ServerRateLimitConfig;
}

const PRESETS: Record<ServerPreset, ServerLimits> = {
  development: { development: true, idleTimeout: 0 },
  production: {
    development: false,
    idleTimeout: 60,
    maxRequestBodySize: 10 * 1024 * 1024,
  },
  test: {
    development: false,
    idleTimeout: 30,
    maxRequestBodySize: 1 * 1024 * 1024,
  },
};

export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  preset: "development",
  trustProxy: false,
  rateLimit: { max: 60, windowMs: 60_000 },
};

let current: ServerConfig = DEFAULT_SERVER_CONFIG;

/** Install the resolved `server` section for runtime consumers. */
export function setServerConfig(config: ServerConfig): void {
  current = config;
}

/** The installed `server` section (defaults when absent). */
export function getServerConfig(): ServerConfig {
  return current;
}

/** Preset defaults overlaid with explicit limit values. */
export function resolveServerLimits(config: ServerConfig = {}): ServerLimits {
  const preset = PRESETS[config.preset ?? "development"];
  const limits: ServerLimits = { ...preset };
  if (config.hostname !== undefined) limits.hostname = config.hostname;
  if (config.maxRequestBodySize !== undefined)
    limits.maxRequestBodySize = config.maxRequestBodySize;
  if (config.idleTimeout !== undefined) limits.idleTimeout = config.idleTimeout;
  if (config.reusePort !== undefined) limits.reusePort = config.reusePort;
  if (config.development !== undefined) limits.development = config.development;
  return limits;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(
  value: unknown,
  key: string,
  { allowZero = false } = {}
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    (allowZero ? value < 0 : value <= 0)
  ) {
    throw new TypeError(
      `config.server.${key} must be a ${allowZero ? "non-negative" : "positive"} integer`
    );
  }
  return value;
}

/** Validate `src/config/server.ts` and return the normalized section. */
export function validateServerConfig(section: unknown): ServerConfig {
  if (section === undefined) return {};
  if (!isRecord(section)) {
    throw new TypeError("config.server must be an object");
  }
  const preset = section["preset"];
  if (
    preset !== undefined &&
    preset !== "development" &&
    preset !== "production" &&
    preset !== "test"
  ) {
    throw new TypeError(
      "config.server.preset must be development|production|test"
    );
  }
  if (
    section["hostname"] !== undefined &&
    typeof section["hostname"] !== "string"
  ) {
    throw new TypeError("config.server.hostname must be a string");
  }
  for (const key of ["trustProxy", "reusePort", "development"] as const) {
    if (section[key] !== undefined && typeof section[key] !== "boolean") {
      throw new TypeError(`config.server.${key} must be a boolean`);
    }
  }
  const rateLimit = section["rateLimit"];
  if (rateLimit !== undefined) {
    if (!isRecord(rateLimit)) {
      throw new TypeError("config.server.rateLimit must be an object");
    }
    positiveInteger(rateLimit["max"], "rateLimit.max");
    positiveInteger(rateLimit["windowMs"], "rateLimit.windowMs");
  }
  return {
    ...(section as ServerConfig),
    ...(section["port"] === undefined
      ? {}
      : {
          port: positiveInteger(section["port"], "port", { allowZero: true }),
        }),
    ...(section["maxRequestBodySize"] === undefined
      ? {}
      : {
          maxRequestBodySize: positiveInteger(
            section["maxRequestBodySize"],
            "maxRequestBodySize"
          ),
        }),
    ...(section["idleTimeout"] === undefined
      ? {}
      : {
          idleTimeout: positiveInteger(section["idleTimeout"], "idleTimeout", {
            allowZero: true,
          }),
        }),
  };
}
