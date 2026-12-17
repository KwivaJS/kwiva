// Dev asset serving — Bun-native directory handler for build output (V4).
//
// The browser entry lives at `/__kwiva/assets/client.js`; its relative
// dynamic-import specifiers therefore resolve to sibling chunks under
// `/__kwiva/assets/chunks/`. Every request is resolved inside the build
// output directory with explicit traversal checks before any file access.

import {
  bunIsAbsolute,
  bunJoinPath,
  bunResolvePath,
} from "@kwivajs/core/bun-native";
import type { ControllerBuilder } from "@kwivajs/http";
import type { AssetManifest } from "@kwivajs/ui";

/** Public prefix for every emitted client asset: entry, chunks, CSS, manifest. */
export const ASSETS_PREFIX = "/__kwiva/assets/";
const MANIFEST_FILE = "asset-manifest.gen.json";

/** MIME type of an emitted asset. */
function assetMime(path: string): string {
  const extension = path.slice(path.lastIndexOf(".")).toLowerCase();
  switch (extension) {
    case ".js":
    case ".mjs":
    case ".cjs":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
    case ".map":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
}

/** True for Bun's hashed chunk names (`index-a1b2c3d4.js`). */
function isHashedChunk(path: string): boolean {
  return /-[A-Za-z0-9]{6,}\.[^./]+$/.test(path);
}

/**
 * Resolve a request-relative asset inside `distDir`. Traversal, absolute
 * paths, encoded separators and null bytes are rejected before any file I/O.
 */
export function resolveAssetPath(
  distDir: string,
  raw: string
): string | undefined {
  if (
    raw === "" ||
    raw.includes("..") ||
    raw.includes("\\") ||
    raw.includes("\0")
  ) {
    return undefined;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return undefined;
  }
  if (
    decoded.includes("..") ||
    decoded.includes("\\") ||
    decoded.includes("\0") ||
    bunIsAbsolute(decoded)
  ) {
    return undefined;
  }
  const segments = decoded.split("/");
  if (segments.some((segment) => segment === "" || segment === ".")) {
    return undefined;
  }
  const base = bunResolvePath(distDir);
  const resolved = bunResolvePath(base, ...segments);
  return resolved.startsWith(`${base}/`) ? resolved : undefined;
}

/** Asset name from a request URL under `ASSETS_PREFIX`. */
function assetName(request: Request): string | undefined {
  const pathname = new URL(request.url).pathname;
  return pathname.startsWith(ASSETS_PREFIX)
    ? pathname.slice(ASSETS_PREFIX.length)
    : undefined;
}

/** Serve one emitted file with the right MIME and cache headers. */
export async function assetResponse(
  distDir: string,
  request: Request
): Promise<Response> {
  const raw = assetName(request);
  const path = raw === undefined ? undefined : resolveAssetPath(distDir, raw);
  if (path === undefined) return new Response("Not found", { status: 404 });
  const file = Bun.file(path);
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: {
      "content-type": assetMime(path),
      "cache-control": isHashedChunk(path)
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    },
  });
}

/** Map an emitted relative path to its public URL under `prefix`. */
function withAssetsPrefix(
  path: string,
  prefix: string = ASSETS_PREFIX
): string {
  return /^(https?:|\/)/i.test(path)
    ? path
    : `${prefix}${path.replace(/^\/+/, "")}`;
}

/**
 * Read `asset-manifest.gen.json` from a build output directory and expose it
 * to the renderer as an `AssetManifest`, with emitted paths mapped to public
 * URLs. Returns `undefined` when no manifest exists (no client build), so a
 * production boot can avoid wiring dead asset URLs.
 */
export async function loadClientAssetManifest(
  distDir: string,
  prefix: string = ASSETS_PREFIX
): Promise<AssetManifest | undefined> {
  try {
    const raw = (await Bun.file(
      bunJoinPath(distDir, MANIFEST_FILE)
    ).json()) as AssetManifest;
    const files: Record<string, string> = {};
    for (const [name, value] of Object.entries(raw.files ?? {})) {
      files[name] = withAssetsPrefix(value, prefix);
    }
    const css = (raw.css ?? []).map((path) => withAssetsPrefix(path, prefix));
    return {
      ...(raw.entry !== undefined ? { entry: raw.entry } : {}),
      files,
      ...(css.length > 0 ? { css } : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * Dev-server manifest: `loadClientAssetManifest` with a fallback entry so a
 * page still renders a script URL before the first bundle exists.
 */
export async function readClientAssetManifest(
  distDir: string
): Promise<AssetManifest> {
  return (
    (await loadClientAssetManifest(distDir)) ?? {
      entry: "client",
      files: {
        client: `${ASSETS_PREFIX}client.js`,
        "client.js": `${ASSETS_PREFIX}client.js`,
      },
    }
  );
}

/**
 * Mount the emitted-asset routes on a controller builder: the legacy entry
 * alias plus every file under `ASSETS_PREFIX`. Shared by the dev server and
 * the production server so both resolve chunks the same way.
 */
export function registerAssetRoutes(
  api: ControllerBuilder,
  distDir: string
): void {
  // Backward-compatible alias — keep relative chunk imports resolving
  // under the canonical `/__kwiva/assets/` directory.
  api.get("/__kwiva/client.js", {
    handler: (ctx) =>
      Response.redirect(
        new URL(`${ASSETS_PREFIX}client.js`, ctx.request.url),
        302
      ),
  });
  api.get("/__kwiva/assets/*", {
    handler: (ctx) => assetResponse(distDir, ctx.request),
  });
}
