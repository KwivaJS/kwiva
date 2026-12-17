// Server assets (ADR-0018) — folder-backed disks for bundled server files.
//
// Every server asset is an ordinary local disk named `assets:<name>`, so
// `storage.disk("assets:server")` reads from `assets/` by default. Names map
// to folders through one config record; `withServerAssets` folds that record
// into a `StorageConfig` so `initStorage` installs the disks unchanged.

import { ValidationError } from "@kwivajs/core";

import type { DiskConfig, StorageConfig } from "../config/storage";

/** One asset entry: a folder, or a folder plus disk options. */
export interface ServerAssetConfig {
  /** Folder the local disk is rooted at. */
  root: string;
  /** Public base URL; when set, `url()` never signs. */
  publicUrl?: string;
  /** Extra local-driver options passed through to the adapter. */
  options?: Record<string, unknown>;
}

export type ServerAssetSource = string | ServerAssetConfig;

/** Asset name -> folder (or explicit entry). The default entry is `server`. */
export type ServerAssetsConfig = Record<string, ServerAssetSource>;

/** Disk-name prefix for server assets. */
export const SERVER_ASSET_PREFIX = "assets:";

/** Name of the default server asset disk. */
export const DEFAULT_SERVER_ASSET = "server";

/** Default folder behind `assets:server`. */
export const DEFAULT_SERVER_ASSET_ROOT = "assets";

/** Disk name for one server asset (`assets:<name>`). */
export function serverAssetDiskName(name: string): string {
  const normalized = typeof name === "string" ? name.trim() : "";
  if (normalized === "") {
    throw new ValidationError("server asset name must be a non-empty string");
  }
  return `${SERVER_ASSET_PREFIX}${normalized}`;
}

function resolveAsset(name: string, source: ServerAssetSource): DiskConfig {
  const entry: ServerAssetConfig =
    typeof source === "string" ? { root: source } : source;
  const root = typeof entry.root === "string" ? entry.root.trim() : "";
  if (root === "") {
    throw new ValidationError(
      `server asset "${name}" needs a non-empty folder`
    );
  }
  const disk: DiskConfig = { driver: "local", root };
  if (entry.publicUrl !== undefined) disk.publicUrl = entry.publicUrl;
  if (entry.options !== undefined) disk.options = { ...entry.options };
  return disk;
}

/**
 * Disk configs for every server asset. `assets:server` always exists and
 * points at `assets/` unless the caller overrides it.
 */
export function createServerAssets(
  config: ServerAssetsConfig = {}
): Record<string, DiskConfig> {
  const sources: ServerAssetsConfig = {
    [DEFAULT_SERVER_ASSET]: DEFAULT_SERVER_ASSET_ROOT,
    ...config,
  };
  const disks: Record<string, DiskConfig> = {};
  for (const [name, source] of Object.entries(sources)) {
    disks[serverAssetDiskName(name)] = resolveAsset(name, source);
  }
  return disks;
}

/**
 * Merge server assets into a storage config (feed the result to
 * `initStorage`). Explicit `disks` entries win over generated asset disks;
 * every other section passes through untouched.
 */
export function withServerAssets(
  config: StorageConfig & { serverAssets?: ServerAssetsConfig } = {}
): StorageConfig {
  const { serverAssets, ...rest } = config;
  return {
    ...rest,
    disks: { ...createServerAssets(serverAssets), ...rest.disks },
  };
}
