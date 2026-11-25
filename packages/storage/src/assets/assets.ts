// `assetUrl()` — hashed build assets (ADR-0018 consequences).
//
// Reads a small JSON manifest (`{ "app.js": "/assets/app.a1b2.js" }`) when one
// exists, otherwise returns the path unchanged behind the chosen base URL.

// Documented sync-read exception: `assetUrl` is synchronous and Bun has no sync file read.
import { readFileSync } from "node:fs";

export interface AssetUrlOptions {
  /** URL prefix, default `/`. */
  baseUrl?: string;
  /** Manifest file path; defaults to `KWIVA_ASSET_MANIFEST` or the public dir. */
  manifestPath?: string;
}

const DEFAULT_MANIFEST = "./public/assets-manifest.json";
const manifestCache = new Map<string, Record<string, string> | null>();

function normalize(path: string): string {
  return path.replace(/^\.?\/+/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function loadManifest(path: string): Record<string, string> | null {
  const cached = manifestCache.get(path);
  if (cached !== undefined) return cached;
  let result: Record<string, string> | null = null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (isRecord(parsed)) {
      const entries: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string") entries[normalize(key)] = value;
      }
      result = entries;
    }
  } catch {
    result = null;
  }
  manifestCache.set(path, result);
  return result;
}

/** Resolve an asset path through the hashed manifest, or return it as-is. */
export function assetUrl(path: string, options: AssetUrlOptions = {}): string {
  const key = normalize(path);
  const manifestPath =
    options.manifestPath ??
    process.env.KWIVA_ASSET_MANIFEST ??
    DEFAULT_MANIFEST;
  const manifest = loadManifest(manifestPath);
  const resolved = manifest?.[key] ?? key;
  const base = (options.baseUrl ?? "/").replace(/\/+$/, "");
  return `${base}/${resolved.replace(/^\/+/, "")}`;
}

/** Clear the cached manifests (tests and build-tool reloads). */
export function clearAssetManifestCache(): void {
  manifestCache.clear();
}
