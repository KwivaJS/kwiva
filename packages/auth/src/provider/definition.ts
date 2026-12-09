// Internal auth provider definition. Provider adapters are selected by
// `src/config/auth.ts`; they are not app-facing `defineX` factories.
//
// The definition is a frozen, plain descriptor: it carries the section and the
// mount path so the server builder can create one Better Auth instance per app.

import type { AuthConfig } from "../config/auth-config";

export interface BetterAuthProviderOptions {
  /** The validated `src/config/auth.ts` section. */
  readonly config: AuthConfig;
  /** Mount path override (defaults to the section's `basePath`). */
  readonly basePath?: string;
  /** Allow the clearly-marked local secret outside production. */
  readonly allowDevSecret?: boolean;
}

/** Defined auth provider: a frozen config snapshot plus its mount path. */
export interface BetterAuthDefinition {
  readonly options: Readonly<BetterAuthProviderOptions>;
  readonly basePath: string;
}

/** Create an auth provider definition for internal boot wiring. */
export function createBetterAuthProvider(
  options: BetterAuthProviderOptions
): BetterAuthDefinition {
  return Object.freeze({
    options: Object.freeze({ ...options }),
    basePath: options.basePath ?? options.config.basePath ?? "/api/auth",
  });
}
