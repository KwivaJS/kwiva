// @kwivajs/core/kernel — the application runtime subpath entry (Wave 2).
//
// The integrator maps `"./kernel"` to this file in package.json. The legacy
// `createKernel` composition seam stays on the main barrel and delegates to
// `createApp` internally; this entry exposes the runtime pieces directly.

export { createApp } from "./app/app";
export type { AppInstance, AppOptions, AppRequestHandler } from "./app/app";

export {
  createProviderRuntime,
  overrideMap,
  providerOverride,
} from "./app/providers/runtime";
export type {
  ProviderOverride,
  ProviderRuntime,
  ProviderRuntimeOptions,
} from "./app/providers/runtime";

export {
  createRequestScope,
  defineProvider,
  defineService,
  isProviderDefinition,
  providerName,
  resolveGraph,
} from "./app/providers";
export type {
  Lifetime,
  ProviderDefinition,
  ProviderDeps,
  ProviderModule,
  ProviderOptions,
  ProviderValue,
  RequestPlan,
  RequestScope,
  RequestScopeOptions,
  ResolvedGraph,
  ResolvedProviderNode,
  VisibilityViolation,
} from "./app/providers";

export { createLifecycle } from "./app/lifecycle";
export type {
  AppLifecycle,
  AppState,
  CloseReport,
  LifecycleDisposer,
  LifecycleOptions,
  LifecyclePhase,
} from "./app/lifecycle";
export { createResourceStack } from "./app/resources";
export type { ResourceDisposer, ResourceStack } from "./app/resources";
export { currentScope, deriveScope, runWithScope } from "./context/scope";
export type { RuntimeScope } from "./context/scope";
