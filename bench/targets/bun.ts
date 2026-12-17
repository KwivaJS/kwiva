// Raw Bun.serve baseline: the same four core routes as the SaltyAom
// reference benchmark, implemented without any framework.
//
// This is an analysis artifact. It does not modify production source.

import { ensureVideo, videoResponse } from "../shared.ts";

const PORT = Number(process.argv[2] ?? 3000);
await ensureVideo();

const server = Bun.serve({
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/") return new Response("Hi");
    if (pathname.startsWith("/id/")) {
      return new Response(
        `${pathname.slice(4)} ${url.searchParams.get("name") ?? ""}`,
        { headers: { "x-powered-by": "benchmark" } }
      );
    }
    if (pathname === "/json" && request.method === "POST") {
      return Response.json(await request.json());
    }
    if (pathname === "/video") return videoResponse();
    return new Response("Not Found", { status: 404 });
  },
});

process.stdout.write(`READY ${server.port}\n`);
