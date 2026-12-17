// Hono baseline on the Bun runtime, mirroring the SaltyAom reference
// implementation (four core routes plus 20 unrequested background routes).
//
// This is an analysis artifact. It does not modify production source.

import { Hono } from "hono";

import { ensureVideo, videoResponse } from "../shared.ts";

const PORT = Number(process.argv[2] ?? 3000);
await ensureVideo();

const app = new Hono();
app.get("/", (c) => c.text("Hi"));
app.get("/id/:id", (c) => {
  c.header("x-powered-by", "benchmark");
  return c.text(`${c.req.param("id")} ${c.req.query("name") ?? ""}`);
});
app.post("/json", async (c) => c.json(await c.req.json()));
app.get("/video", () => videoResponse());

for (let i = 0; i < 20; i++) app.get(`/background/${i}`, (c) => c.text("ok"));

const server = Bun.serve({ port: PORT, fetch: app.fetch });
process.stdout.write(`READY ${server.port}\n`);
