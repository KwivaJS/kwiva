// Elysia baseline on the Bun runtime, mirroring the SaltyAom reference
// implementation (four core routes plus 20 unrequested background routes).
//
// This is an analysis artifact. It does not modify production source.

import { Elysia } from "elysia";

import { ensureVideo, videoResponse } from "../shared.ts";

const PORT = Number(process.argv[2] ?? 3000);
await ensureVideo();

const app = new Elysia()
  .get("/", () => "Hi")
  .get("/id/:id", ({ params, query, set }) => {
    set.headers["x-powered-by"] = "benchmark";
    return `${params.id} ${(query as Record<string, unknown>)["name"] ?? ""}`;
  })
  .post("/json", ({ body }) => body)
  .get("/video", () => videoResponse());

for (let i = 0; i < 20; i++) app.get(`/background/${i}`, () => "ok");

app.listen(PORT);
process.stdout.write(`READY ${PORT}\n`);
