// @kwiva/ui — navigation domain: context, hydration, soft visits, Link.

export {
  fetchEnvelope,
  pathnameOf,
  renderPageState,
  resolvePage,
  RouterEvents,
  usePage,
  useRouter,
} from "./navigation";
export type {
  BundledPage,
  PageEnvelope,
  PageState,
  Router,
  RouterEvent,
  RouterEventPayload,
  VisitOptions,
} from "./navigation";
export { hydrateApp } from "./hydration";
export type { HydrateAppOptions } from "./hydration";
export { Link, setLinkPrefetcher } from "./link";
export type { LinkProps } from "./link";
export { installScrollRestoration } from "./scroll";
export type { ScrollRestorationOptions } from "./scroll";
