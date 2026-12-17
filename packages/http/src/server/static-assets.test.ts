import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { serveAsset, type StaticAssetOptions } from "./static-assets";

const BODY = "0123456789";

let base: string;
let root: string;
let outside: string;

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), "kwiva-static-"));
  root = join(base, "public");
  outside = join(base, "secret.txt");
  mkdirSync(join(root, "nested"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<h1>home</h1>");
  writeFileSync(join(root, "hello.txt"), BODY);
  writeFileSync(join(root, "hello.txt.gz"), gzipSync(BODY));
  writeFileSync(join(root, "plain.txt"), BODY);
  writeFileSync(join(root, "nested", "index.html"), "<h1>nested</h1>");
  writeFileSync(outside, "top-secret");
});

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
});

function options(
  overrides: Partial<StaticAssetOptions> = {}
): StaticAssetOptions {
  return { root, ...overrides };
}

function request(
  path: string,
  headers: Record<string, string> = {},
  method = "GET"
): Request {
  return new Request(`http://localhost${path}`, { method, headers });
}

async function serve(
  path: string,
  headers: Record<string, string> = {},
  overrides: Partial<StaticAssetOptions> = {},
  method = "GET"
): Promise<Response | undefined> {
  return serveAsset(request(path, headers, method), options(overrides));
}

describe("serveAsset", () => {
  test("serves a file with MIME type, validators and length", async () => {
    const response = await serve("/hello.txt");
    expect(response).toBeDefined();
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toContain("text/plain");
    expect(response?.headers.get("content-length")).toBe("10");
    expect(response?.headers.get("etag")?.startsWith("W/")).toBe(true);
    expect(response?.headers.get("last-modified")).not.toBeNull();
    expect(response?.headers.get("accept-ranges")).toBe("bytes");
    expect(await response?.text()).toBe(BODY);
  });

  test("serves directory indexes", async () => {
    const home = await serve("/");
    expect(home?.status).toBe(200);
    expect(await home?.text()).toBe("<h1>home</h1>");

    const nested = await serve("/nested/");
    expect(await nested?.text()).toBe("<h1>nested</h1>");
  });

  test("honors custom index names", async () => {
    writeFileSync(join(root, "default.htm"), "default");
    const response = await serve("/", {}, { indexNames: ["default.htm"] });
    expect(await response?.text()).toBe("default");
    rmSync(join(root, "default.htm"));
  });

  test("returns 304 for If-None-Match", async () => {
    const first = await serve("/hello.txt");
    const tag = first?.headers.get("etag") ?? "";
    const cached = await serve("/hello.txt", { "if-none-match": tag });
    expect(cached?.status).toBe(304);
    expect(cached?.headers.get("etag")).toBe(tag);
    expect(await cached?.text()).toBe("");
  });

  test("returns 304 for If-Modified-Since", async () => {
    const first = await serve("/hello.txt");
    const modified = first?.headers.get("last-modified") ?? "";
    const cached = await serve("/hello.txt", {
      "if-modified-since": modified,
    });
    expect(cached?.status).toBe(304);
  });

  test("serves a single byte range", async () => {
    const response = await serve("/hello.txt", { range: "bytes=2-5" });
    expect(response?.status).toBe(206);
    expect(response?.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(response?.headers.get("content-length")).toBe("4");
    expect(await response?.text()).toBe("2345");

    const suffix = await serve("/hello.txt", { range: "bytes=-3" });
    expect(await suffix?.text()).toBe("789");
  });

  test("returns 416 for an unsatisfiable range", async () => {
    const response = await serve("/hello.txt", { range: "bytes=20-30" });
    expect(response?.status).toBe(416);
    expect(response?.headers.get("content-range")).toBe("bytes */10");
  });

  test("ignores multi-range requests", async () => {
    const response = await serve("/hello.txt", { range: "bytes=0-1,4-5" });
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe(BODY);
  });

  test("negotiates a precompressed variant", async () => {
    const response = await serve(
      "/hello.txt",
      { "accept-encoding": "gzip" },
      { encodings: { gzip: ".gz" } }
    );
    expect(response?.headers.get("content-encoding")).toBe("gzip");
    expect(response?.headers.get("vary")).toBe("accept-encoding");
    const bytes = new Uint8Array(await response!.arrayBuffer());
    expect(bytes).toEqual(new Uint8Array(gzipSync(BODY)));

    const plain = await serve("/hello.txt");
    expect(plain?.headers.get("content-encoding")).toBeNull();
  });

  test("falls back to the original when no variant exists", async () => {
    const response = await serve(
      "/plain.txt",
      { "accept-encoding": "gzip" },
      { encodings: { gzip: ".gz" } }
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-encoding")).toBeNull();
    expect(await response?.text()).toBe(BODY);
  });

  test("HEAD returns headers without a body", async () => {
    const response = await serve("/hello.txt", {}, {}, "HEAD");
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-length")).toBe("10");
    expect(response?.headers.get("content-type")).toContain("text/plain");
    expect(await response?.text()).toBe("");
  });

  test("rejects traversal attempts", async () => {
    for (const path of [
      "/%2e%2e/secret.txt",
      "/%2e%2e%2fsecret.txt",
      "/%2e%2e%5csecret.txt",
      "/hello.txt%00.png",
    ]) {
      const response = await serve(path);
      expect(response?.status).toBe(404);
      expect(await response?.text()).not.toContain("top-secret");
    }
  });

  test("decodes exactly once", async () => {
    const response = await serve("/%252e%252e/secret.txt");
    expect(response?.status).toBe(404);
    expect(await response?.text()).not.toContain("top-secret");
  });

  test("404 by default and undefined with fallthrough", async () => {
    const missing = await serve("/missing.txt");
    expect(missing?.status).toBe(404);

    const fallthrough = await serve("/missing.txt", {}, { fallthrough: true });
    expect(fallthrough).toBeUndefined();

    const traversal = await serve(
      "/%2e%2e/secret.txt",
      {},
      { fallthrough: true }
    );
    expect(traversal).toBeUndefined();
  });

  test("applies maxAge and extra headers", async () => {
    const response = await serve(
      "/hello.txt",
      {},
      {
        maxAge: 60,
        headers: { "x-served-by": "kwiva" },
      }
    );
    expect(response?.headers.get("cache-control")).toBe("public, max-age=60");
    expect(response?.headers.get("x-served-by")).toBe("kwiva");
  });
});
