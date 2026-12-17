// Signed routes: HMAC verification, expiry, tamper, method binding, both
// transports and signed param selection (W4-05, ADR-0145).

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import { signed, signedUrl } from "./signed";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

const SECRET = "w4-test-secret";
const ORIGIN = "http://localhost";

function appContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

function serve(params?: string[]) {
  const guard = signed({
    secret: SECRET,
    ...(params === undefined ? {} : { params }),
  });
  const controller = defineController({
    routes: (api) => {
      api.get("/signed", { middleware: [guard], handler: () => "ok" });
      api.post("/signed", { middleware: [guard], handler: () => "posted" });
      api.get("/signed-other", { middleware: [guard], handler: () => "other" });
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appContext(),
    controllers: [{ name: "SignedController", controller }],
  });
  return server;
}

const request = (path: string, init?: RequestInit) =>
  new Request(`${ORIGIN}${path}`, init);

/** Move `expires`/`signature` from the query into the signature header. */
function headerForm(url: string): { path: string; header: string } {
  const parsed = new URL(url, ORIGIN);
  const expires = parsed.searchParams.get("expires") ?? "";
  const signature = parsed.searchParams.get("signature") ?? "";
  parsed.searchParams.delete("expires");
  parsed.searchParams.delete("signature");
  const query = parsed.searchParams.toString();
  return {
    path: `${parsed.pathname}${query === "" ? "" : `?${query}`}`,
    header: `expires=${expires}&signature=${signature}`,
  };
}

describe("signed routes", () => {
  test("accepts a valid query-form URL", async () => {
    const server = serve();
    const url = await signedUrl("/signed", {}, { secret: SECRET, expires: 60 });
    const res = await server.handle(request(url));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  test("rejects an expired URL", async () => {
    const server = serve();
    const url = await signedUrl("/signed", {}, { secret: SECRET, expires: -5 });
    const res = await server.handle(request(url));
    expect(res.status).toBe(403);
  });

  test("rejects a tampered path", async () => {
    const server = serve();
    const url = await signedUrl("/signed", {}, { secret: SECRET, expires: 60 });
    const tampered = url.replace("/signed?", "/signed-other?");
    const res = await server.handle(request(tampered));
    expect(res.status).toBe(403);
  });

  test("rejects tampered params", async () => {
    const server = serve();
    const url = await signedUrl(
      "/signed",
      { page: 1 },
      { secret: SECRET, expires: 60 }
    );
    const res = await server.handle(request(url.replace("page=1", "page=2")));
    expect(res.status).toBe(403);
  });

  test("rejects a signature minted for another method", async () => {
    const server = serve();
    const url = await signedUrl("/signed", {}, { secret: SECRET, expires: 60 });
    const res = await server.handle(request(url, { method: "POST" }));
    expect(res.status).toBe(403);
  });

  test("accepts the header transport", async () => {
    const server = serve();
    const url = await signedUrl(
      "/signed",
      { page: 1 },
      { secret: SECRET, expires: 60 }
    );
    const { path, header } = headerForm(url);
    const res = await server.handle(
      request(path, { headers: { "x-kwiva-signature": header } })
    );
    expect(res.status).toBe(200);
  });

  test("query order does not matter (params are canonicalized)", async () => {
    const server = serve();
    const url = await signedUrl(
      "/signed",
      { a: 1, b: 2 },
      { secret: SECRET, expires: 60 }
    );
    const parsed = new URL(url, ORIGIN);
    const reordered = new URLSearchParams(parsed.searchParams);
    const a = reordered.get("a") ?? "";
    const b = reordered.get("b") ?? "";
    reordered.delete("a");
    reordered.delete("b");
    reordered.append("b", b);
    reordered.append("a", a);
    const res = await server.handle(
      request(`${parsed.pathname}?${reordered.toString()}`)
    );
    expect(res.status).toBe(200);
  });

  test("selected params: unsigned query params may vary", async () => {
    const server = serve(["page"]);
    const url = await signedUrl(
      "/signed",
      { page: 1, sort: "asc" },
      { secret: SECRET, expires: 60, params: ["page"] }
    );
    const tamperedSort = url.replace("sort=asc", "sort=desc");
    expect((await server.handle(request(tamperedSort))).status).toBe(200);
    const tamperedPage = url.replace("page=1", "page=2");
    expect((await server.handle(request(tamperedPage))).status).toBe(403);
  });

  test("absolute expiry is accepted until that instant", async () => {
    const server = serve();
    const now = Date.now();
    const url = await signedUrl(
      "/signed",
      {},
      { secret: SECRET, expires: Math.floor(now / 1000) + 60, absolute: true }
    );
    expect((await server.handle(request(url))).status).toBe(200);
    const stale = await signedUrl(
      "/signed",
      {},
      { secret: SECRET, expires: Math.floor(now / 1000) - 60, absolute: true }
    );
    expect((await server.handle(request(stale))).status).toBe(403);
  });
});
