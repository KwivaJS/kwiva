// @kwivajs/core — providers domain (Wave 1 kernel, runtime in Wave 2).
//
// Wave 2 wires this into `createApp` (`src/kernel.ts` subpath entry); the main
// `src/index.ts` barrel is unchanged.

export {
  defineProvider,
  defineService,
  isProviderDefinition,
  providerName,
} from "./define-provider";
export type {
  Lifetime,
  ProviderDefinition,
  ProviderDeps,
  ProviderOptions,
  ProviderValue,
} from "./define-provider";
export {
  MissingProviderError,
  ProviderCycleError,
  ProviderLifetimeError,
  ProviderVisibilityError,
  resolveGraph,
} from "./graph";
export type {
  ProviderModule,
  RequestPlan,
  ResolvedGraph,
  ResolvedProviderNode,
  VisibilityViolation,
} from "./graph";
export { createRequestScope } from "./scope";
export type { RequestScope, RequestScopeOptions } from "./scope";
export {
  createProviderRuntime,
  overrideMap,
  providerOverride,
} from "./runtime";
export type {
  ProviderOverride,
  ProviderRuntime,
  ProviderRuntimeOptions,
} from "./runtime";
