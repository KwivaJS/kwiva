// Asset manifest — content-hashed client bundle URLs (R2b Wave 3).
//
// The build writes a JSON manifest (`entry` + `files`). Pages inject the
// entry script and its CSS without hard-coding hashes. Unknown entries fall
// back to the raw name (dev/unbundled).

import { escapeHtml } from "@kwivajs/core/html";

export interface AssetManifest {
  /** Default entry name (e.g. `client`). */
  readonly entry?: string;
  /** Logical name → emitted path (`client.js` → `/assets/client-abc123.js`). */
  readonly files?: Readonly<Record<string, string>>;
  /** CSS files attached to every document. */
  readonly css?: ReadonlyArray<string>;
}

/** Validate/parse a manifest JSON value (throws `TypeError`). */
export function parseAssetManifest(value: unknown): AssetManifest {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("asset manifest must be an object");
  }
  const record = value as Record<string, unknown>;
  if (record["entry"] !== undefined && typeof record["entry"] !== "string") {
    throw new TypeError("asset manifest `entry` must be a string");
  }
  if (record["files"] !== undefined) {
    const files = record["files"];
    if (typeof files !== "object" || files === null) {
      throw new TypeError("asset manifest `files` must be an object");
    }
    for (const [key, path] of Object.entries(files)) {
      if (typeof path !== "string") {
        throw new TypeError(`asset manifest file "${key}" must be a string`);
      }
    }
  }
  if (record["css"] !== undefined) {
    if (
      !Array.isArray(record["css"]) ||
      record["css"].some((item) => typeof item !== "string")
    ) {
      throw new TypeError("asset manifest `css` must be a string array");
    }
  }
  return value as AssetManifest;
}

/** Resolve a logical asset name to its emitted URL. */
export function assetUrl(
  manifest: AssetManifest,
  name: string
): string | undefined {
  return manifest.files?.[name];
}

export interface AssetTags {
  /** `<link>`/`<script>` tags for the document head (styles included). */
  readonly head: string;
  /** Entry script URL (appended to the body scripts). */
  readonly script: string | undefined;
}

/** Only relative or http(s) URLs may be injected as asset tags. */
function safeAssetUrl(url: string): boolean {
  if (url.startsWith("//")) return false;
  return /^(https?:|\/)/i.test(url);
}

/** Resolve the entry script + stylesheet tags for a document. */
export function assetTags(
  manifest: AssetManifest,
  entry: string = manifest.entry ?? "client"
): AssetTags {
  const styles = (manifest.css ?? [])
    .filter(safeAssetUrl)
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`);
  const script = assetUrl(manifest, `${entry}.js`) ?? assetUrl(manifest, entry);
  return {
    head: styles.join("\n    "),
    script: script !== undefined && safeAssetUrl(script) ? script : undefined,
  };
}
