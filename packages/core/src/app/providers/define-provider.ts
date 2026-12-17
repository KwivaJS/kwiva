// Provider definitions (Wave 1 kernel, greenfield DI).
//
// A provider is a typed definition record: an explicit `inject` map of other
// definitions, a factory that receives their values, a lifetime, and an
// optional disposer. Tokens ARE the definitions (no strings, no reflection).
//
// `defineService` is the business-logic flavour: same runtime, singleton by
// default. This is the greenfield `defineService`; the legacy function-based
// one in `../define-service.ts` is untouched in Wave 1.

/** How long an instance lives and who disposes it. */
export type Lifetime = "singleton" | "request" | "transient";

/**
 * A provider definition. `T` is the produced value; dependencies are erased
 * here (the graph owns resolution) so definitions compose in inject maps.
 */
export interface ProviderDefinition<T = unknown> {
  readonly kind: "provider";
  readonly lifetime: Lifetime;
  readonly inject: Readonly<Record<string, ProviderDefinition<unknown>>>;
  use(deps: Record<string, unknown>): T;
  dispose?(value: T): void | Promise<void>;
  /** Diagnostic identity; the exported const name is not visible here. */
  readonly name?: string;
}

/** The value a provider definition produces. */
export type ProviderValue<P> =
  P extends ProviderDefinition<infer T> ? T : never;

/** The resolved dependency map for an inject record. */
export type ProviderDeps<
  D extends Record<string, ProviderDefinition<unknown>>,
> = { [K in keyof D]: ProviderValue<D[K]> };

export interface ProviderOptions<
  T,
  D extends Record<string, ProviderDefinition<unknown>>,
> {
  /** Defaults to `singleton`. */
  readonly lifetime?: Lifetime;
  /** Explicit dependencies, keyed by the name the factory sees. */
  readonly inject?: D;
  readonly use: (deps: ProviderDeps<D>) => T;
  readonly dispose?: (value: T) => void | Promise<void>;
  /** Optional diagnostic name used in graph errors. */
  readonly name?: string;
}

/** Define a provider with explicit dependencies and a lifetime. */
export function defineProvider<
  T,
  D extends Record<string, ProviderDefinition<unknown>> = {},
>(options: ProviderOptions<T, D>): ProviderDefinition<T> {
  const inject = (options.inject ?? {}) as Record<
    string,
    ProviderDefinition<unknown>
  >;
  return Object.freeze({
    kind: "provider" as const,
    lifetime: options.lifetime ?? "singleton",
    inject: Object.freeze({ ...inject }),
    use: options.use as (deps: Record<string, unknown>) => T,
    ...(options.dispose === undefined ? {} : { dispose: options.dispose }),
    ...(options.name === undefined ? {} : { name: options.name }),
  });
}

/** Define a business-logic provider: singleton unless overridden. */
export function defineService<
  T,
  D extends Record<string, ProviderDefinition<unknown>> = {},
>(options: ProviderOptions<T, D>): ProviderDefinition<T> {
  return defineProvider({
    ...options,
    lifetime: options.lifetime ?? "singleton",
  });
}

/** True when a value is a provider definition. */
export function isProviderDefinition(
  value: unknown
): value is ProviderDefinition<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "provider"
  );
}

/** Diagnostic label for a provider (falls back to a stable placeholder). */
export function providerName(provider: ProviderDefinition<unknown>): string {
  return provider.name ?? "<anonymous>";
}
