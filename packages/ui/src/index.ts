// @kwiva/ui — pages, layouts, server rendering (M4).
//
// Sealed engines: `react`/`react-dom` stay peer-only (never bundled by the
// framework); the renderer runs on `react-dom/server` behind this package.

export {
  definePage,
  notFound,
  PageNotFound,
  PageRedirect,
  redirect,
  resolveHead,
} from "./define-page";
export type {
  DefinePageOptions,
  Page,
  PageHead,
  PageLoadContext,
} from "./define-page";
export {
  layoutComponent,
  layoutSegments,
  matchPath,
  resolveLayouts,
} from "./layout-resolution";
export type {
  DiscoveredLayout,
  LayoutComponent,
  LayoutProps,
  ResolvedLayout,
} from "./layout-resolution";
export { pagesFromRegistry } from "./pages";
export type { DiscoveredPage, PageUnit } from "./pages";
export {
  escapeHtml,
  renderDocument,
  renderHead,
  renderNotFound,
  renderPage,
  serializeSeed,
} from "./renderer";
export type { HydrationSeed, RenderOptions } from "./renderer";
export {
  fetchEnvelope,
  hydrateApp,
  Link,
  renderPageState,
  resolvePage,
  RouterEvents,
  usePage,
  useRouter,
} from "./navigation";
export type {
  BundledPage,
  HydrateAppOptions,
  LinkProps,
  PageEnvelope,
  PageState,
  Router,
  RouterEvent,
  RouterEventPayload,
  VisitOptions,
} from "./navigation";
