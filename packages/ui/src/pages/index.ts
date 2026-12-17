// @kwivajs/ui — pages domain: page factory, registry, layout resolution.

export {
  badRequest,
  definePage,
  notFound,
  PageBadRequest,
  PageNotFound,
  PageRedirect,
  redirect,
  resolveHead,
} from "./define-page";
export type {
  DefinePageOptions,
  Page,
  PageHead,
  PageLoaderDepsContext,
  PageLoadContext,
} from "./define-page";
export {
  layoutComponent,
  layoutLoader,
  layoutPatternSegments,
  layoutSegments,
  matchPath,
  resolveLayouts,
} from "./layout-resolution";
export type {
  DiscoveredLayout,
  LayoutComponent,
  LayoutLoad,
  LayoutProps,
  ResolvedLayout,
} from "./layout-resolution";
export { pagesFromRegistry } from "./pages";
export type { DiscoveredPage, PageUnit } from "./pages";
export { pageDescriptors, pageTree } from "./tree";
export { ErrorBoundary } from "./error-boundary";
export type { ErrorBoundaryProps } from "./error-boundary";
