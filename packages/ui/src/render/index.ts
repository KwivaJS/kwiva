// @kwiva/ui — render domain: SSR pipeline + document shell (browser-safe).
//
// Bun-native server-only page serving lives in `./server` and is reached only
// through the `@kwiva/ui/server` subpath (`src/server.ts`), never through this
// barrel — pulling it here would drag `@kwiva/http` into browser bundles.

export {
  escapeHtml,
  renderDocument,
  renderHead,
  renderNotFound,
  renderPage,
  serializeSeed,
} from "./renderer";
export {
  documentEpilogue,
  documentPrologue,
  documentPrologueWithSeed,
} from "./document";
export { assetTags, assetUrl, parseAssetManifest } from "./assets";
export type { AssetManifest, AssetTags } from "./assets";
export { renderRoute, type RenderRouteOptions } from "./route";
export { renderErrorPage } from "./errors";
export type { ErrorPageOptions } from "./errors";
export { streamPage } from "./stream";
export type { StreamPageOptions } from "./stream";
export type {
  HydrationSeed,
  QueryRendering,
  RenderOptions,
  RouteDataEntry,
  RouteEnvelopeV2,
} from "./renderer";
