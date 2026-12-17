// API versioning middleware (W4-07, ADR-0145).
//
// One resolved version per request, from the first strategy that carries an
// explicit value:
//
//   1. URL path prefix          /api/v2/posts
//   2. Accept media type        application/vnd.kwiva.v2+json
//   3. X-API-Version header     2
//   4. the app default          (no explicit version anywhere)
//
// An explicit version that is not in the registry is a 400, never a silent
// fallback. Deprecated registry entries stage `Deprecation` / `Sunset`
// response headers. `versionedGroup()` mounts routes under the matching URI
// prefix using the controller group machinery, so controller and module
// prefixes still compose outside it.

import { KwivaError } from "@kwivajs/core";

import type { ControllerBuilder } from "../controller/define-controller";
import type { HttpContext } from "../pipeline/context";
import { defineMiddleware, type Middleware } from "./define-middleware";

/** Registry metadata for one version. */
export interface ApiVersionInfo {
  /** Stage `Deprecation: true` on responses served by this version. */
  deprecated?: boolean;
  /** `Sunset` header value (HTTP date or anything `Date` can parse). */
  sunset?: string | Date;
  /** Free-form note emitted as a `Warning: 299 - "…"` header. */
  message?: string;
}

/** A version list or a metadata registry keyed by version. */
export type ApiVersionRegistry =
  ReadonlyArray<string> | Readonly<Record<string, ApiVersionInfo | true>>;

export interface ApiVersionOptions {
  /** Known versions (normalized without a leading `v`). */
  versions: ApiVersionRegistry;
  /** Version used when no strategy carries an explicit value. */
  defaultVersion?: string;
  /** Mount point for the URL strategy (default `/api`). */
  pathPrefix?: string;
  /** Header carrying the version (default `x-api-version`). */
  header?: string;
  /** Accept media type around the version (default `application/vnd.kwiva.v{version}+json`). */
  mediaTypePrefix?: string;
  mediaTypeSuffix?: string;
}

/** Options for `versionedGroup`. */
export interface VersionedGroupOptions {
  /** Prefix before the version segment (default `/api`). */
  prefix?: string;
  /** Route-name prefix for the group (default `v<version>`). */
  name?: string;
  /** Extra middleware for every route in the group. */
  middleware?: Array<Middleware | string>;
}

const DEFAULT_PATH_PREFIX = "/api";
const DEFAULT_HEADER = "x-api-version";
const DEFAULT_MEDIA_PREFIX = "application/vnd.kwiva.v";
const DEFAULT_MEDIA_SUFFIX = "+json";
const VERSION_SEGMENT = /^v?\d+(?:\.\d+)*$/i;

/** Canonical version form (`V2` → `2`). */
export function normalizeVersion(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return trimmed.startsWith("v") ? trimmed.slice(1) : trimmed;
}

function registryOf(versions: ApiVersionRegistry): Map<string, ApiVersionInfo> {
  const registry = new Map<string, ApiVersionInfo>();
  if (Array.isArray(versions)) {
    for (const version of versions as ReadonlyArray<string>) {
      registry.set(normalizeVersion(version), {});
    }
    return registry;
  }
  for (const [version, info] of Object.entries(
    versions as Readonly<Record<string, ApiVersionInfo | true>>
  )) {
    registry.set(normalizeVersion(version), info === true ? {} : info);
  }
  return registry;
}

function pathVersion(
  pathname: string,
  prefix: string,
  known: Map<string, ApiVersionInfo>
): string | undefined {
  const clean = prefix === "/" ? "" : prefix.replace(/\/+$/, "");
  if (!pathname.startsWith(`${clean}/`)) return undefined;
  const segment = pathname.slice(clean.length + 1).split("/")[0] ?? "";
  if (segment === "") return undefined;
  const normalized = normalizeVersion(segment);
  if (VERSION_SEGMENT.test(segment) || known.has(normalized)) return normalized;
  return undefined;
}

function acceptVersion(
  accept: string | undefined,
  prefix: string,
  suffix: string
): string | undefined {
  if (accept === undefined) return undefined;
  for (const part of accept.split(",")) {
    const media = (part.split(";")[0] ?? "").trim().toLowerCase();
    if (!media.startsWith(prefix) || !media.endsWith(suffix)) continue;
    const version = media.slice(prefix.length, media.length - suffix.length);
    if (version !== "") return normalizeVersion(version);
  }
  return undefined;
}

function headerVersion(
  headers: Record<string, string | undefined>,
  name: string
): string | undefined {
  const value = headers[name.toLowerCase()];
  return value === undefined || value.trim() === ""
    ? undefined
    : normalizeVersion(value);
}

interface ResolvedVersion {
  version: string;
  explicit: boolean;
}

function resolveVersion(
  ctx: HttpContext,
  options: ApiVersionOptions,
  known: Map<string, ApiVersionInfo>
): ResolvedVersion | undefined {
  const pathname = new URL(ctx.request.url).pathname;
  const fromPath = pathVersion(
    pathname,
    options.pathPrefix ?? DEFAULT_PATH_PREFIX,
    known
  );
  if (fromPath !== undefined) return { version: fromPath, explicit: true };
  const fromAccept = acceptVersion(
    ctx.headers["accept"],
    options.mediaTypePrefix ?? DEFAULT_MEDIA_PREFIX,
    options.mediaTypeSuffix ?? DEFAULT_MEDIA_SUFFIX
  );
  if (fromAccept !== undefined) return { version: fromAccept, explicit: true };
  const fromHeader = headerVersion(
    ctx.headers,
    options.header ?? DEFAULT_HEADER
  );
  if (fromHeader !== undefined) return { version: fromHeader, explicit: true };
  if (options.defaultVersion === undefined) return undefined;
  return { version: normalizeVersion(options.defaultVersion), explicit: false };
}

function httpDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toUTCString();
}

function stageDeprecation(ctx: HttpContext, info: ApiVersionInfo): void {
  if (info.deprecated !== true) return;
  ctx.header("Deprecation", "true");
  if (info.sunset !== undefined) ctx.header("Sunset", httpDate(info.sunset));
  if (info.message !== undefined)
    ctx.header("Warning", `299 - "${info.message}"`);
}

function unknownVersion(
  version: string,
  known: Map<string, ApiVersionInfo>
): KwivaError {
  return new KwivaError("BAD_REQUEST", `Unknown API version "${version}"`, {
    fields: { version, available: [...known.keys()].sort() },
  });
}

/** Define the API-versioning middleware. */
export function apiVersioning(options: ApiVersionOptions): Middleware {
  const known = registryOf(options.versions);
  return defineMiddleware((ctx, next) => {
    const resolved = resolveVersion(ctx, options, known);
    if (resolved === undefined) return next();
    if (!known.has(resolved.version)) {
      throw unknownVersion(resolved.version, known);
    }
    stageDeprecation(ctx, known.get(resolved.version) ?? {});
    ctx.header("X-API-Version", resolved.version);
    return next({ apiVersion: resolved.version });
  });
}

/** The version resolved for this request (undefined when unversioned). */
export function apiVersion(ctx: HttpContext): string | undefined {
  return ctx.apiVersion;
}

/**
 * Mount routes under `/api/v<n>` using a controller group: controller and
 * module prefixes stay outside the group, and the version middleware can
 * resolve the same segment from the path.
 */
export function versionedGroup(
  api: ControllerBuilder,
  version: string,
  setup: (group: ControllerBuilder) => void,
  options: VersionedGroupOptions = {}
): void {
  const normalized = normalizeVersion(version);
  api.group(
    {
      prefix: `${(options.prefix ?? DEFAULT_PATH_PREFIX).replace(/\/+$/, "")}/v${normalized}`,
      name: options.name ?? `v${normalized}`,
      ...(options.middleware === undefined
        ? {}
        : { middleware: options.middleware }),
    },
    setup
  );
}
