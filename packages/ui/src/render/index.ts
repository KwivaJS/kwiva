// @kwivajs/ui — render domain: SSR pipeline + document shell (browser-safe).
//
// Bun-native server-only page serving lives in `./server` and is reached only
// through the `@kwivajs/ui/server` subpath (`src/server.ts`), never through this
// barrel — pulling it here would drag `@kwivajs/http` into browser bundles.

export { renderHead, renderNotFound } from "./renderer";
export {
  documentEpilogue,
  documentPrologue,
  documentPrologueWithSeed,
  escapeHtml,
  renderDocument,
  serializeSeed,
} from "./document";
export { renderPage } from "./page-route";
export { assetTags, assetUrl, parseAssetManifest } from "./assets";
export type { AssetManifest, AssetTags } from "./assets";
export { renderRoute, type RenderRouteOptions } from "./route";
export { renderErrorPage } from "./errors";
export type { ErrorPageOptions } from "./errors";
export { streamPage, renderTreeToString } from "./stream";
export type { RenderTreeOptions, StreamPageOptions } from "./stream";
export { ErrorBoundary, StreamBoundary, Suspense } from "./suspense";
export type { StreamBoundaryProps } from "./suspense";
export type {
  HydrationSeed,
  QueryRendering,
  RenderOptions,
  RouteDataEntry,
  RouteEnvelopeV2,
} from "./renderer";
