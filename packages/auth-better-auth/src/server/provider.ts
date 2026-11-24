// Better Auth server provider. The engine is created lazily from the defined
// provider and mounted through the existing Elysia-backed AppServer seam.

import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { betterAuth, type BetterAuthOptions } from "better-auth";

import { runWithAuth, type AuthScope, type User } from "@kwiva/core";
import { getKysely } from "@kwiva/data";
import { getElysia, type AppServer } from "@kwiva/http";

import type { BetterAuthDefinition } from "../definition";

type BetterAuthInstance = ReturnType<typeof betterAuth>;

const instances = new WeakMap<BetterAuthDefinition, BetterAuthInstance>();

function resolveSecret(definition: BetterAuthDefinition): string {
  const secret = definition.options.secret ?? process.env.BETTER_AUTH_SECRET;
  if (secret !== undefined && secret !== "") return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Better Auth requires `secret` or BETTER_AUTH_SECRET in production"
    );
  }
  return "kwiva-local-development-secret";
}

function createInstance(definition: BetterAuthDefinition): BetterAuthInstance {
  const options = definition.options;
  const config = {
    appName: options.appName ?? "Kwiva",
    basePath: definition.basePath,
    secret: resolveSecret(definition),
    database: kyselyAdapter(getKysely(), { type: "postgres" }),
    emailAndPassword: options.emailAndPassword ?? { enabled: true },
    ...(options.baseURL === undefined ? {} : { baseURL: options.baseURL }),
    ...(options.socialProviders === undefined
      ? {}
      : { socialProviders: options.socialProviders }),
    ...(options.plugins === undefined ? {} : { plugins: options.plugins }),
    ...(options.trustedOrigins === undefined
      ? {}
      : { trustedOrigins: [...options.trustedOrigins] }),
  } as BetterAuthOptions;
  const instance = betterAuth(config);
  instances.set(definition, instance);
  return instance;
}

/** Resolved Better Auth session in Kwiva's stable shape. */
export interface BetterAuthSessionResult {
  readonly user: User | null;
  readonly session: Record<string, unknown> | null;
  readonly raw: unknown;
}

/** A lazily-created Better Auth server bound to one Kwiva definition. */
export interface BetterAuthServer {
  /** Better Auth's web-standard fetch handler. */
  readonly handler: (request: Request) => Promise<Response>;
  /** Underlying Better Auth instance (advanced usage only). */
  readonly instance: BetterAuthInstance;
  /** Resolve the current session from request cookies/headers. */
  resolveSession(request: Request): Promise<BetterAuthSessionResult>;
  /** Resolve an Ambient Kwiva auth scope from the current session. */
  resolveAuthScope(request: Request): Promise<AuthScope>;
}

function toResult(value: unknown): BetterAuthSessionResult {
  if (value === null || value === undefined) {
    return { user: null, session: null, raw: null };
  }
  const result = value as {
    user?: { id?: unknown } & Record<string, unknown>;
    session?: Record<string, unknown>;
  };
  const id = result.user?.id;
  if (typeof id !== "string" || id === "") {
    return { user: null, session: null, raw: value };
  }
  return {
    user: result.user as User,
    session: result.session ?? null,
    raw: value,
  };
}

/** Create (or reuse) the Better Auth server for a definition. */
export function createBetterAuthServer(
  definition: BetterAuthDefinition
): BetterAuthServer {
  const instance = instances.get(definition) ?? createInstance(definition);
  return {
    handler: (request) => instance.handler(request),
    instance,
    async resolveSession(request) {
      return toResult(
        await instance.api.getSession({ headers: request.headers })
      );
    },
    async resolveAuthScope(request) {
      const resolved = await this.resolveSession(request);
      return { user: resolved.user };
    },
  };
}

/** Resolve a session without constructing a long-lived server handle. */
export function resolveBetterAuthSession(
  definition: BetterAuthDefinition,
  request: Request
): Promise<BetterAuthSessionResult> {
  return createBetterAuthServer(definition).resolveSession(request);
}

/** Run `fn` inside the ambient Kwiva auth scope resolved by Better Auth. */
export async function withBetterAuthScope<T>(
  definition: BetterAuthDefinition,
  request: Request,
  fn: () => T
): Promise<T> {
  const server = createBetterAuthServer(definition);
  return runWithAuth(await server.resolveAuthScope(request), fn);
}

/** Mount a Better Auth fetch handler onto a Kwiva AppServer. */
export function mountBetterAuth(
  server: AppServer,
  definition: BetterAuthDefinition
): BetterAuthServer {
  const provider = createBetterAuthServer(definition);
  getElysia(server).mount(definition.basePath, provider.handler as never);
  return provider;
}
