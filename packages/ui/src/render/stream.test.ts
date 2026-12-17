// Streaming document path: Suspense order, seed/script placement, errors.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import { Suspense } from "./suspense";
import { streamPage } from "./stream";
import type { HydrationSeed } from "./types";

const seed: HydrationSeed = { props: { id: 1 }, session: null };

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
  decoder: TextDecoder
): Promise<string> {
  let text = "";
  while (!text.includes(needle)) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value !== undefined) text += decoder.decode(value, { stream: true });
  }
  return text;
}

describe("streamPage", () => {
  test("flushes the Suspense fallback before the resolved chunk", async () => {
    const gate = deferred();
    async function Later() {
      await gate.promise;
      return createElement("p", null, "resolved-content");
    }
    const response = await streamPage({
      head: "<title>stream</title>",
      tree: createElement(
        "main",
        null,
        createElement(
          Suspense,
          { fallback: createElement("p", null, "stream-fallback") },
          createElement(Later)
        )
      ),
      seed,
      clientScript: "/client.js",
    });
    const body = response.body;
    if (body === null) throw new Error("expected a streamed body");
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const beforeResolve = await readUntil(reader, "stream-fallback", decoder);
    expect(beforeResolve).toContain("stream-fallback");
    expect(beforeResolve).not.toContain("resolved-content");
    gate.resolve();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value !== undefined) rest += decoder.decode(value, { stream: true });
    }
    expect(rest).toContain("resolved-content");
  });

  test("keeps the seed and client script around the tree (late seed)", async () => {
    const html = await (
      await streamPage({
        head: "<title>stream</title>",
        tree: createElement("p", null, "tree-content"),
        seed,
        clientScript: "/client.js",
      })
    ).text();
    const treeAt = html.indexOf("tree-content");
    expect(treeAt).toBeGreaterThan(-1);
    expect(html.indexOf("window.__KWIVA__")).toBeGreaterThan(treeAt);
    expect(html.indexOf("/client.js")).toBeGreaterThan(treeAt);
    expect(html.trimEnd().endsWith("</html>")).toBe(true);
  });

  test("keeps the early seed in the prologue and the client script last", async () => {
    const html = await (
      await streamPage({
        head: "<title>stream</title>",
        tree: createElement("p", null, "tree-content"),
        seed,
        clientScript: "/client.js",
        earlySeed: true,
      })
    ).text();
    const seedAt = html.indexOf("window.__KWIVA__");
    const treeAt = html.indexOf("tree-content");
    expect(seedAt).toBeGreaterThan(-1);
    expect(seedAt).toBeLessThan(treeAt);
    expect(html.indexOf("/client.js")).toBeGreaterThan(treeAt);
  });

  test("an uncaught render error reaches onError and the document closes", async () => {
    const errors: unknown[] = [];
    function Boom(): never {
      throw new Error("boom-uncaught");
    }
    const html = await (
      await streamPage({
        head: "<title>stream</title>",
        tree: createElement(
          "main",
          null,
          createElement(
            Suspense,
            { fallback: createElement("p", null, "error-fallback") },
            createElement(Boom)
          )
        ),
        seed,
        clientScript: "/client.js",
        onError: (error) => {
          errors.push(error);
        },
      })
    ).text();
    expect(errors.map((error) => String(error)).join(" ")).toContain(
      "boom-uncaught"
    );
    expect(html).toContain("error-fallback");
    expect(html).toContain("/client.js");
    expect(html.trimEnd().endsWith("</html>")).toBe(true);
  });

  test("a failed shell still returns a complete 500 document", async () => {
    function Boom(): never {
      throw new Error("shell-failed");
    }
    const response = await streamPage({
      head: "<title>stream</title>",
      tree: createElement(Boom),
      seed,
      clientScript: "/client.js",
      onError: () => {},
    });
    expect(response.status).toBe(500);
    const html = await response.text();
    expect(html).toContain("Something went wrong");
    expect(html).toContain("shell-failed");
    expect(html).toContain("window.__KWIVA__");
    expect(html).toContain("/client.js");
  });

  test("every emitted script carries the nonce", async () => {
    const gate = deferred();
    async function Later() {
      await gate.promise;
      return createElement("p", null, "nonce-content");
    }
    const response = await streamPage({
      head: "<title>stream</title>",
      tree: createElement(
        "main",
        null,
        createElement(
          Suspense,
          { fallback: createElement("p", null, "nonce-fallback") },
          createElement(Later)
        )
      ),
      seed,
      clientScript: "/client.js",
      nonce: "abc123",
      earlySeed: true,
    });
    gate.resolve();
    const html = await response.text();
    const scripts = html.match(/<script/g) ?? [];
    const nonced = html.match(/<script nonce="abc123"/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    expect(nonced.length).toBe(scripts.length);
  });

  test("an aborted request errors the stream instead of completing it", async () => {
    const controller = new AbortController();
    controller.abort();
    const response = await streamPage({
      head: "<title>stream</title>",
      tree: createElement("p", null, "aborted-content"),
      seed,
      clientScript: "/client.js",
      signal: controller.signal,
    });
    await expect(response.text()).rejects.toBeDefined();
  });
});
