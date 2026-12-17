// Maintenance mode (W4-06, ADR-0145).
//
// The flag lives outside the process so every worker and the CLI agree:
// cache/KV when a shared driver is configured, a file otherwise. Middleware
// answers 503 with `Retry-After`, JSON or HTML by content negotiation, and
// bypasses health probes, the Panel, configured IPs/CIDRs, verified internal
// calls and already-signed requests.

import {
  escapeHtml,
  getCache,
  getKv,
  type Cache,
  type Kv,
} from "@kwivajs/core";
import {
  bunExists,
  bunJoinPath,
  bunReadText,
  bunRemoveFile,
  bunWriteText,
} from "@kwivajs/core/bun-native";
import ipaddr from "ipaddr.js";

import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";
import { hasValidSignature, signedRequest } from "./signed";

/** Persisted maintenance flag (shared by middleware and CLI). */
export interface MaintenanceState {
  enabled: boolean;
  /** Message shown on the 503 page/JSON. */
  message?: string;
  /** `Retry-After` in seconds. */
  retryAfter?: number;
  /** Extra IPs/CIDRs allowed through while down. */
  allow?: string[];
  /** Unix-ms write time (informational). */
  updatedAt?: number;
}

/** Seam so the flag can live in cache, KV, a file, or a test double. */
export interface MaintenanceStore {
  read(): Promise<MaintenanceState | undefined>;
  write(state: MaintenanceState): Promise<void>;
  clear(): Promise<void>;
}

/** Default flag file when no shared store is configured. */
export function maintenanceFilePath(root: string = process.cwd()): string {
  return bunJoinPath(root, ".kwiva", "maintenance.json");
}

/** Maintenance flag in the process cache (no expiry). */
export function cacheMaintenanceStore(
  cache: Cache = getCache(),
  key = "maintenance"
): MaintenanceStore {
  return {
    read: async () => (await cache.get(key)) as MaintenanceState | undefined,
    write: async (state) => cache.set(key, state, { ttl: 0 }),
    clear: async () => cache.delete(key),
  };
}

/** Maintenance flag in the process KV (no expiry). */
export function kvMaintenanceStore(
  kv: Kv = getKv(),
  key = "maintenance"
): MaintenanceStore {
  return {
    read: async () => (await kv.get(key)) as MaintenanceState | undefined,
    write: async (state) => kv.set(key, state, { ttl: 0 }),
    clear: async () => kv.delete(key),
  };
}

/** Maintenance flag in a JSON file (cross-process fallback). */
export function fileMaintenanceStore(
  path: string = maintenanceFilePath()
): MaintenanceStore {
  return {
    async read() {
      if (!(await bunExists(path))) return undefined;
      try {
        return JSON.parse(await bunReadText(path)) as MaintenanceState;
      } catch {
        return undefined;
      }
    },
    async write(state) {
      await bunWriteText(path, `${JSON.stringify(state, null, 2)}\n`);
    },
    async clear() {
      await bunRemoveFile(path);
    },
  };
}

/**
 * Pick the store both the server and the CLI will use: a non-memory cache,
 * then a non-memory KV, then the flag file. The memory drivers are
 * process-local, so they can never carry a flag between `kwiva down` and a
 * running server.
 */
export function resolveMaintenanceStore(
  config: Record<string, unknown> | undefined,
  options: { filePath?: string } = {}
): MaintenanceStore {
  const cache = config?.["cache"] as { driver?: string } | undefined;
  if (cache?.driver !== undefined && cache.driver !== "memory") {
    return cacheMaintenanceStore();
  }
  const kv = config?.["kv"] as { driver?: string } | undefined;
  if (kv?.driver !== undefined && kv.driver !== "memory") {
    return kvMaintenanceStore();
  }
  return fileMaintenanceStore(options.filePath ?? maintenanceFilePath());
}

/** Read the flag through a store (default: resolved from app config). */
export async function readMaintenance(
  store: MaintenanceStore
): Promise<MaintenanceState | undefined> {
  return store.read();
}

/** Write the flag through a store. */
export async function writeMaintenance(
  store: MaintenanceStore,
  state: MaintenanceState
): Promise<void> {
  await store.write(state);
}

/** Clear the flag through a store. */
export async function clearMaintenance(store: MaintenanceStore): Promise<void> {
  await store.clear();
}

export interface MaintenanceOptions {
  /** Explicit store; defaults to `resolveMaintenanceStore(config)`. */
  store?: MaintenanceStore;
  /** Flag file path when the file store is selected. */
  filePath?: string;
  /** Extra IPs/CIDRs allowed through while down. */
  allow?: string[];
  /** Default `Retry-After` seconds when the state does not set one. */
  retryAfter?: number;
  /** Default message when the state does not set one. */
  message?: string;
  /** Paths that always pass (default: common health probes). */
  healthPaths?: string[];
  /** Panel mount point that always passes (`false` disables). */
  panelPath?: string | false;
  /** Secret verifying signed internal calls (`x-kwiva-signature` form). */
  internalSecret?: string;
  /** Custom internal-call predicate. */
  isInternal?: (ctx: HttpContext) => boolean | Promise<boolean>;
  /** Custom HTML renderer for the 503 page. */
  render?: (state: MaintenanceState) => string;
}

const DEFAULT_HEALTH_PATHS = [
  "/health",
  "/healthz",
  "/ready",
  "/readyz",
  "/live",
  "/livez",
  "/up",
];
const DEFAULT_PANEL_PATH = "/panel";

type ParsedAddress = ReturnType<typeof ipaddr.parse>;

function parseAddress(value: string): ParsedAddress | undefined {
  try {
    const parsed = ipaddr.parse(value);
    const mapped = parsed as ParsedAddress & {
      isIPv4MappedAddress?(): boolean;
      toIPv4Address?(): ParsedAddress;
    };
    return mapped.isIPv4MappedAddress?.() === true
      ? (mapped.toIPv4Address?.() ?? parsed)
      : parsed;
  } catch {
    return undefined;
  }
}

/** Address matches an exact IP or CIDR range (ipaddr.js, both families). */
export function ipMatches(address: string, range: string): boolean {
  const parsed = parseAddress(address);
  if (parsed === undefined) return false;
  try {
    if (range.includes("/")) {
      const [network, bits] = ipaddr.parseCIDR(range);
      return parsed.match(network, bits);
    }
    const target = parseAddress(range);
    return target !== undefined && parsed.toString() === target.toString();
  } catch {
    return false;
  }
}

function pathBypass(path: string, options: MaintenanceOptions): boolean {
  for (const health of options.healthPaths ?? DEFAULT_HEALTH_PATHS) {
    if (path === health || path.startsWith(`${health}/`)) return true;
  }
  const panel = options.panelPath ?? DEFAULT_PANEL_PATH;
  return panel !== false && (path === panel || path.startsWith(`${panel}/`));
}

async function bypasses(
  ctx: HttpContext,
  state: MaintenanceState,
  options: MaintenanceOptions
): Promise<boolean> {
  if (pathBypass(new URL(ctx.request.url).pathname, options)) return true;
  const allow = [...(options.allow ?? []), ...(state.allow ?? [])];
  if (allow.some((range) => ipMatches(ctx.ip, range))) return true;
  if (options.isInternal !== undefined && (await options.isInternal(ctx))) {
    return true;
  }
  if (
    options.internalSecret !== undefined &&
    (await hasValidSignature(ctx, { secret: options.internalSecret }))
  ) {
    return true;
  }
  return signedRequest(ctx);
}

function prefersHtml(accept: string | undefined): boolean {
  if (accept === undefined) return false;
  const html = accept.indexOf("text/html");
  if (html === -1) return false;
  const json = accept.indexOf("application/json");
  return json === -1 || html < json;
}

function renderPage(message: string): string {
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Maintenance</title><style>",
    "body{font-family:system-ui,sans-serif;background:#0b0d12;color:#e6e8ee;",
    "display:grid;place-items:center;min-height:100vh;margin:0}",
    "main{max-width:32rem;padding:2rem;text-align:center}",
    "h1{font-size:1.6rem;margin:0 0 .75rem}p{line-height:1.6;color:#a9b0c0}",
    "</style></head><body><main><h1>We'll be right back</h1><p>",
    escapeHtml(message),
    "</p></main></body></html>",
  ].join("");
}

function maintenanceResponse(
  ctx: HttpContext,
  state: MaintenanceState,
  options: MaintenanceOptions
): Response {
  const retryAfter = state.retryAfter ?? options.retryAfter ?? 3600;
  const message =
    state.message ??
    options.message ??
    "The application is down for maintenance. Please try again later.";
  const headers: Record<string, string> = {
    "retry-after": String(retryAfter),
    "cache-control": "no-store",
  };
  if (prefersHtml(ctx.headers["accept"])) {
    const html = options.render?.(state) ?? renderPage(message);
    return new Response(html, {
      status: 503,
      headers: { ...headers, "content-type": "text/html; charset=utf-8" },
    });
  }
  return Response.json(
    { maintenance: true, message, retryAfter },
    { status: 503, headers }
  );
}

/** Define the maintenance-mode middleware. */
export function maintenance(options: MaintenanceOptions = {}): Middleware {
  let resolved: MaintenanceStore | undefined;
  const storeFor = (ctx: HttpContext): MaintenanceStore => {
    if (options.store !== undefined) return options.store;
    resolved ??= resolveMaintenanceStore(
      ctx.context.config as Record<string, unknown>,
      options.filePath === undefined ? {} : { filePath: options.filePath }
    );
    return resolved;
  };
  return defineMiddleware(async (ctx, next) => {
    const state = await storeFor(ctx).read();
    if (state === undefined || state.enabled !== true) return next();
    if (await bypasses(ctx, state, options)) return next();
    return maintenanceResponse(ctx, state, options);
  });
}
