// Scalar API reference page and its optional locally-installed bundle.
// Split from `openapi.ts` so document generation and docs UI stay separate.

import { bunDirname, bunJoinPath } from "@kwivajs/core/bun-native";

import type { OpenAPIOptions } from "./openapi";

/** Scalar API reference page (UI bundle pointed at the spec). */
export function scalarDocsHtml(options: OpenAPIOptions = {}): string {
  const specPath = options.specPath ?? "/openapi.json";
  const scriptUrl =
    options.docsScriptUrl ??
    "https://cdn.jsdelivr.net/npm/@scalar/api-reference";
  const configuration =
    options.scalar === undefined ? undefined : JSON.stringify(options.scalar);
  const attributes = [
    `id="api-reference"`,
    `data-url="${specPath}"`,
    ...(configuration !== undefined
      ? [`data-configuration='${configuration.replaceAll("'", "&#39;")}'`]
      : []),
  ].join(" ");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>API Reference</title>
<meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body>
<script ${attributes}></script>
<script src="${scriptUrl}"></script>
</body>
</html>`;
}

/**
 * The Scalar browser bundle when `@scalar/api-reference` is installed
 * (optional peer). Returns undefined so the docs page falls back to the CDN.
 */
export function localScalarBundle(): string | undefined {
  try {
    const entry = Bun.resolveSync("@scalar/api-reference", import.meta.dir);
    const bundle = bunJoinPath(bunDirname(entry), "browser", "standalone.js");
    // `size` is synchronous and throws when the file is absent.
    return Bun.file(bundle).size > 0 ? bundle : undefined;
  } catch {
    return undefined;
  }
}
