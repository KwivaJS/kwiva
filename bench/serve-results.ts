// Read-only stats endpoint for benchmark artifacts.
//
// Usage: bun bench/serve-results.ts <dir> [port]
//
// Serves the results directory over HTTP so a run is observable without
// exec/file/log access: /progress.json, /results.json, /results.md and the
// per-target server logs under /server-logs/. The benchmark container starts
// this in the background before the suite runs and keeps it alive afterwards.
//
// This is an analysis artifact. It does not modify production source.

import { readdir } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

const DIR = normalize(process.argv[2] ?? import.meta.dir);
const PORT = Number(process.argv[3] ?? 8080);

const types: Record<string, string> = {
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
};

const server = Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    if (path === "/") {
      const entries = (await readdir(DIR)).sort();
      const links = entries
        .map((entry) => `<a href="/${entry}">${entry}</a>`)
        .join("<br>\n");
      return new Response(links, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    const full = normalize(join(DIR, path));
    if (full !== DIR && !full.startsWith(DIR + sep)) {
      return new Response("Forbidden", { status: 403 });
    }
    const file = Bun.file(full);
    if (!(await file.exists())) return new Response("Not found", { status: 404 });
    return new Response(file, {
      headers: {
        "content-type": types[extname(full)] ?? "application/octet-stream",
        "cache-control": "no-store",
      },
    });
  },
});

process.stdout.write(
  `STATS READY http://0.0.0.0:${server.port} serving ${DIR}\n`
);
