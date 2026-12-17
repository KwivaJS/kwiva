// @kwivajs/client — hooks domain: query client + data/WS/form hooks.

export {
  ClientProvider,
  clearQueryCache,
  createQueryClient,
  createQueryRendering,
  dehydrateClient,
  flushQueryClient,
  getQueryClient,
  resetQueryClient,
} from "./query-client";
export type { ClientProviderProps, SsrQueryRendering } from "./query-client";
export { routeKey, useList, useResource } from "./use-reads";
export type { QueryHookOptions, RouteArgs as HookArgs } from "./use-reads";
export { invalidate, routeFamily, useMutation } from "./use-mutation";
export type {
  MutateOptions,
  MutationHookOptions,
  KwivaMutationResult,
} from "./use-mutation";
export { useInfiniteList } from "./use-infinite-list";
export type {
  InfiniteListOptions,
  InfiniteListResult,
} from "./use-infinite-list";
export {
  aggregateStatus,
  connectRoute,
  onAggregateStatus,
  resolveReconnect,
  reconnectDelayMs,
  DEFAULT_RECONNECT,
} from "./connection";
export type {
  ConnectRouteOptions,
  ConnectionStatus,
  ManagedSocket,
  ReconnectPolicy,
  SocketHandlers,
  WsSocketStatus,
} from "./connection";
export { useConnectionState, useWsSubscription } from "./use-ws";
export type { WsSubscriptionOptions, WsSubscriptionResult } from "./use-ws";
export { useForm } from "./use-form";
export type { FormErrors, UseFormOptions, UseFormResult } from "./use-form";
export { useLocale } from "./use-locale";
