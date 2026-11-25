// Request and app context (ADR-0008, ADR-0013, ADR-0014).
//
// `AppContext` is the app-scoped kernel handed to `defineService(({ context }) => …)`
// and embedded on every request as `ctx.context`. `RequestContext` is the
// per-request shape: request-scoped fields hang off `ctx` directly, and the
// base is extended additively by later phases — http adds `input`,
// `waitUntil`, `redirect`; auth adds `session`, `user`, `can`; data adds
// `db`, `tenant`.

import type { ConfigDefinition } from "../config/define-config";
import type { Logger } from "../logger/logger";

/**
 * Permission seam. The HTTP pipeline calls this for routes that declare
 * `permission`; the owning auth package installs the checker at boot, keeping
 * core and http free of an auth dependency.
 */
export interface PermissionChecker {
  can(ctx: RequestContext, ability: string): boolean | Promise<boolean>;
}

/** App-scoped kernel: the typed analogue of Laravel's service container. */
export interface AppContext {
  config: ConfigDefinition;
  services: Record<string, unknown>;
  state: Record<string, unknown>;
  decorate: Record<string, unknown>;
  resolve: Record<string, unknown>;
  logger: Logger;
  /** Installed by the auth package; absent means no permission enforcement. */
  permissions?: PermissionChecker;
}

/**
 * The per-request context. Base fields are frozen in core; later phases
 * extend it additively via `RequestContextWith`.
 */
export interface RequestContext {
  request: Request;
  response: Response;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  store: Record<string, unknown>;
  logger: Logger;
  context: AppContext;
}

/** Extend the request context additively (e.g. `RequestContextWith<{ input: … }>`). */
export type RequestContextWith<T> = RequestContext & T;

/**
 * Auth session record (M5). Frozen additive-only: `@kwiva/http` and
 * `@kwiva/auth` compile against this shape — add optional fields only,
 * never rename or remove.
 */
export interface Session {
  id: string;
  userId: string;
  /** Expiry as a unix millisecond timestamp. */
  expiresAt: number;
  /** Remember-me sessions (long-lived, committed under a separate cookie). */
  remember?: boolean;
  [k: string]: unknown;
}

/**
 * Auth user record (M5). Frozen additive-only (same contract as `Session`):
 * the identity a session resolves to; apps narrow it with their own fields.
 */
export interface User {
  id: string;
  [k: string]: unknown;
}

/** Build the app-scoped kernel from the assembled app and merged config. */
export function createAppContext(
  config: ConfigDefinition,
  services: Record<string, unknown> = {},
  state: Record<string, unknown> = {},
  decorate: Record<string, unknown> = {},
  resolve: Record<string, unknown> = {},
  logger: Logger
): AppContext {
  return { config, services, state, decorate, resolve, logger };
}

/** Build a request context from an incoming Request and the app kernel. */
export function createContext(
  request: Request,
  app: AppContext
): RequestContext {
  return {
    request,
    response: new Response(),
    params: {},
    query: {},
    body: undefined,
    store: {},
    logger: app.logger.child({ requestId: requestIdOf(request) }),
    context: app,
  };
}

function requestIdOf(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}
