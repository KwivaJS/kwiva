// @kwivajs/ui — navigation domain: context, hydration, soft visits, Link.

export {
  fetchEnvelope,
  mergePreserved,
  NavigationContext,
  pathnameOf,
  renderPageState,
  resolvePage,
  resolvePageForState,
  RouterEvents,
  usePage,
  useRouter,
} from "./navigation";
export type {
  BundledPage,
  EnvelopeMatch,
  NavigationContextValue,
  PageEnvelope,
  PageState,
  RouteBlocker,
  RouteBoundary,
  Router,
  RouterEvent,
  RouterEventPayload,
  VisitOptions,
} from "./navigation";
export { applyHead, hydrateApp, parseSeed } from "./hydration";
export type { HydrateAppOptions, RouterFlags } from "./hydration";
export { Link, compileHref, setLinkPrefetcher } from "./link";
export type { LinkCommonProps, LinkProps, LinkSearch } from "./link";
export {
  dedupeRouteFetch,
  invalidateRoute,
  readRouteCache,
  routeCacheKey,
  scopeRouteCache,
  writeRouteCache,
  DEFAULT_GC_TIME,
  DEFAULT_STALE_TIME,
} from "./cache";
export type { RouteCacheOptions } from "./cache";
export { readSnapshot, writeSnapshot } from "./history";
export type { RouteSnapshot } from "./history";
export { resolveModules } from "./modules";
export type { ModuleLoader } from "./modules";
export { createVisit, prefetchRoute, refreshRoute } from "./visit";
export type { VisitFunction, VisitRuntime } from "./visit";
export {
  useBlocker,
  useLocation,
  useMatch,
  useNavigate,
  useNavigation,
  useParams,
  useRoute,
  useSearch,
} from "./hooks";
export type {
  LocationInfo,
  NavigateFunction,
  NavigateOptions,
  NavigationState,
  NavigationStatus,
  RouteInfo,
} from "./hooks";
export type {
  NeedsParams,
  ParamsOf,
  RegisteredPages,
  RouteEntry,
  RoutePath,
  RouterRegister,
  SearchOf,
} from "./register";
export { installScrollRestoration } from "./scroll";
export type { ScrollRestorationOptions } from "./scroll";
export { createRouterTimeline } from "./devtools";
export type { RouterTimeline, RouterTimelineEntry } from "./devtools";
