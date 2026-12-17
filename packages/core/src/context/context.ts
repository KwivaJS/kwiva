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

/** The named-service bag an app context carries (see `ServicesOf`). */
export type ServiceBag = Record<string, unknown>;

/**
 * A raw query-string value. Repeated keys are arrays where the host query
 * parser supports them (ADR-0139); validated input narrows this further via
 * the route's Standard Schema and stays `unknown` at the `input.query` seam.
 */
export type QueryValue = string | string[];

/** The raw query-string bag on a request context. */
export type QueryValues = Record<string, QueryValue>;

/** App-scoped kernel: the typed analogue of Laravel's service container. */
export interface AppContext<S extends ServiceBag = ServiceBag> {
  config: ConfigDefinition;
  services: S;
  state: Record<string, unknown>;
  decorate: Record<string, unknown>;
  resolve: Record<string, unknown>;
  logger: Logger;
  /** Installed by the auth package; absent means no permission enforcement. */
  permissions?: PermissionChecker;
  /**
   * App-owned database handle. Installed at boot by the host (data wrapper),
   * read through the ambient app-context scope by `getKysely()`. Keeps core
   * dependency-free while allowing two apps with different databases in one
   * process; the deprecated `configureDatabase()` shim is the fallback.
   */
  database?: DatabaseSeam;
}

/** Minimal structural seam for an app-owned database (rule 2). */
export interface DatabaseSeam {
  destroy?(): Promise<void>;
  [member: string]: unknown;
}

/**
 * The per-request context. Base fields are frozen in core; later phases
 * extend it additively via `RequestContextWith`.
 */
export interface RequestContext<S extends ServiceBag = ServiceBag> {
  request: Request;
  response: Response;
  params: Record<string, string>;
  query: QueryValues;
  body: unknown;
  store: Record<string, unknown>;
  logger: Logger;
  context: AppContext<S>;
}

/** Extend the request context additively (e.g. `RequestContextWith<{ input: … }>`). */
export type RequestContextWith<
  T,
  S extends ServiceBag = ServiceBag,
> = RequestContext<S> & T;

/**
 * Auth session record (M5). Frozen additive-only: `@kwivajs/http` and
 * `@kwivajs/auth` compile against this shape — add optional fields only,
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
export function createAppContext<S extends ServiceBag = ServiceBag>(
  config: ConfigDefinition,
  services: S = {} as S,
  state: Record<string, unknown> = {},
  decorate: Record<string, unknown> = {},
  resolve: Record<string, unknown> = {},
  logger: Logger
): AppContext<S> {
  return { config, services, state, decorate, resolve, logger };
}

/** Build a request context from an incoming Request and the app kernel. */
export function createContext<S extends ServiceBag = ServiceBag>(
  request: Request,
  app: AppContext<S>
): RequestContext<S> {
  // `response` is a legacy placeholder (no runtime reader). Keep the public
  // type intact but allocate the Response only if someone actually reads it.
  let placeholder: Response | undefined;
  return {
    request,
    get response(): Response {
      return (placeholder ??= new Response());
    },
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
