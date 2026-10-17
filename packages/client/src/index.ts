// @kwiva/client — typed client singleton, data hooks, WebSocket hooks
// (M4). Engines sealed here: `@elysia/eden` (transport) and
// `@tanstack/react-query` (hook cache) are imported only inside this package.

export { validateClientConfig } from "./client-config";
export type {
  ClientConfig,
  ClientErrorHook,
  ClientErrorShape,
  WebSocketConfig,
} from "./client-config";
export {
  callRoute,
  client,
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
} from "./route-tree";
export {
  ClientProvider,
  createQueryClient,
  dehydrateClient,
  getQueryClient,
  resetQueryClient,
} from "./hooks/query-client";
export { routeKey, useList, useResource } from "./hooks/use-reads";
export type {
  QueryHookOptions,
  RouteArgs as HookArgs,
} from "./hooks/use-reads";
export { invalidate, routeFamily, useMutation } from "./hooks/use-mutation";
export type {
  MutateOptions,
  MutationHookOptions,
  KwivaMutationResult,
} from "./hooks/use-mutation";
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
