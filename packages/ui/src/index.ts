// @kwiva/ui — pages, layouts, navigation, server rendering (M4).
//
// Sealed engines: `react`/`react-dom` stay peer-only (never bundled by the
// framework); the renderer runs on `react-dom/server` behind this package.

export { ErrorBoundary } from "./pages/error-boundary";
export type { ErrorBoundaryProps } from "./pages/error-boundary";
export {
  definePage,
  layoutComponent,
  layoutSegments,
  matchPath,
  notFound,
  PageNotFound,
  PageRedirect,
  pagesFromRegistry,
  redirect,
  resolveHead,
  resolveLayouts,
} from "./pages";
export type {
  DefinePageOptions,
  DiscoveredLayout,
  DiscoveredPage,
  LayoutComponent,
  LayoutProps,
  Page,
  PageHead,
  PageLoadContext,
  PageUnit,
  ResolvedLayout,
} from "./pages";
export {
  assetTags,
  assetUrl,
  documentEpilogue,
  documentPrologue,
  escapeHtml,
  parseAssetManifest,
  renderDocument,
  renderErrorPage,
  renderHead,
  renderNotFound,
  renderPage,
  serializeSeed,
  streamPage,
} from "./render";
export type {
  AssetManifest,
  AssetTags,
  ErrorPageOptions,
  HydrationSeed,
  RenderOptions,
  StreamPageOptions,
} from "./render";
export {
  defineIsland,
  disposeIslands,
  hydrateIslands,
  renderIsland,
} from "./islands";
export type {
  DefineIslandOptions,
  HydrateIslandsOptions,
  Island,
  IslandHydration,
} from "./islands";
export { robotsResponse, robotsTxt, sitemap, sitemapResponse } from "./seo";
export type { RobotsOptions, SitemapEntry, SitemapOptions } from "./seo";
export {
  fetchEnvelope,
  hydrateApp,
  installScrollRestoration,
  Link,
  renderPageState,
  resolvePage,
  RouterEvents,
  setLinkPrefetcher,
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
  ScrollRestorationOptions,
  RouterEvent,
  RouterEventPayload,
  VisitOptions,
} from "./navigation";
