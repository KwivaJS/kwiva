// App-facing Better Auth provider definition (ADR-0009 `defineX` contract).

export interface BetterAuthProviderOptions {
  /** Application name shown by Better Auth. */
  readonly appName?: string;
  /** Base URL advertised to Better Auth (defaults to the incoming request). */
  readonly baseURL?: string;
  /** Mount path for the Better Auth fetch handler (default `/api/auth`). */
  readonly basePath?: string;
  /** Auth secret; defaults to `BETTER_AUTH_SECRET`. */
  readonly secret?: string;
  /** Better Auth plugins, supplied by the app or a Kwiva preset. */
  readonly plugins?: readonly unknown[];
  /** Email/password settings passed through to Better Auth. */
  readonly emailAndPassword?: unknown;
  /** Social/OAuth provider settings passed through to Better Auth. */
  readonly socialProviders?: unknown;
  /** Trusted origins passed through to Better Auth. */
  readonly trustedOrigins?: readonly string[];
}

/** Defined Better Auth provider. */
export interface BetterAuthDefinition {
  readonly options: Readonly<BetterAuthProviderOptions>;
  readonly basePath: string;
}

/** Define a Better Auth provider. */
export function defineBetterAuth(
  options: BetterAuthProviderOptions = {}
): BetterAuthDefinition {
  return Object.freeze({
    options: Object.freeze({ ...options }),
    basePath: options.basePath ?? "/api/auth",
  });
}
