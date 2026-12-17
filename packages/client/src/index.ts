// @kwivajs/client — typed client singleton, data hooks, WebSocket hooks
// (M4). The route transport is native fetch (no HTTP client engine is
// sealed); `@tanstack/react-query` (hook cache) is imported only inside this
// package.

export { validateClientConfig } from "./config";
export type {
  ClientConfig,
  ClientErrorHook,
  ClientErrorShape,
  WebSocketConfig,
} from "./config";
export {
  callRoute,
  client,
  clientLocale,
  createClient,
  getClientSnapshot,
  initClient,
  resetClient,
  substitutePath,
  toClientError,
} from "./client";
export type {
  CallOptions,
  ClientSnapshot,
  InitClientOptions,
  RouteMap,
  RouteMapEntry,
  ServerHandle,
} from "./client";
export type {
  ClientRegister,
  RouteArgs,
  RouteMethod,
  RouteRecord,
  TypedClient,
} from "./route-types";
export {
  ClientProvider,
  clearQueryCache,
  createQueryClient,
  createQueryRendering,
  dehydrateClient,
  flushQueryClient,
  getQueryClient,
  resetQueryClient,
} from "./hooks/query-client";
export type {
  ClientProviderProps,
  SsrQueryRendering,
} from "./hooks/query-client";
export {
  prefetchRoute,
  routeKey,
  useList,
  useResource,
} from "./hooks/use-reads";
export type { PrefetchOptions } from "./hooks/use-reads";
export type {
  QueryHookOptions,
  RouteArgs as HookArgs,
} from "./hooks/use-reads";
export { invalidate, routeFamily, useMutation } from "./hooks/use-mutation";
export type {
  MutateOptions,
  MutationHookOptions,
  KwivaMutationResult,
  OptimisticUpdate,
} from "./hooks/use-mutation";
export { useUpload } from "./hooks/use-upload";
export type { UploadVariables } from "./hooks/use-upload";
export { clearPersistedCache, enableCachePersistence } from "./cache/persist";
export type { CacheStorage, PersistCacheOptions } from "./cache/persist";
export { createTokenRefreshFetch } from "./auth/token-refresh";
export type { TokenRefreshOptions } from "./auth/token-refresh";
export { useInfiniteList } from "./hooks/use-infinite-list";
export type {
  InfiniteListOptions,
  InfiniteListResult,
} from "./hooks/use-infinite-list";
export {
  aggregateStatus,
  connectRoute,
  onAggregateStatus,
  resolveReconnect,
  reconnectDelayMs,
  DEFAULT_RECONNECT,
} from "./hooks/connection";
export type {
  ConnectRouteOptions,
  ConnectionStatus,
  ManagedSocket,
  ReconnectPolicy,
  SocketHandlers,
  WsSocketStatus,
} from "./hooks/connection";
export { useConnectionState, useWsSubscription } from "./hooks/use-ws";
export type {
  WsSubscriptionOptions,
  WsSubscriptionResult,
} from "./hooks/use-ws";
export { useForm } from "./hooks/use-form";
export type {
  FormErrors,
  UseFormOptions,
  UseFormResult,
} from "./hooks/use-form";
