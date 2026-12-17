// @kwivajs/storage — assets domain: hashed-asset URLs and server-asset disks
// (ADR-0018).
export { assetUrl, clearAssetManifestCache } from "./assets";
export type { AssetUrlOptions } from "./assets";
export {
  createServerAssets,
  serverAssetDiskName,
  withServerAssets,
  DEFAULT_SERVER_ASSET,
  DEFAULT_SERVER_ASSET_ROOT,
  SERVER_ASSET_PREFIX,
} from "./server-assets";
export type {
  ServerAssetConfig,
  ServerAssetSource,
  ServerAssetsConfig,
} from "./server-assets";
