// Buffered document path: Suspense resolves before the string is sent.

import { describe, expect, test } from "bun:test";
import { createElement, Suspense } from "react";

import { documentResponse } from "./document-response";
import type { HydrationSeed } from "./types";

const seed: HydrationSeed = { props: { name: "buffered" }, session: null };

describe("documentResponse (buffered)", () => {
  test("contains the fully resolved Suspense content", async () => {
    async function Later() {
      await Promise.resolve();
      return createElement("p", null, "buffered-resolved");
    }
    const tree = createElement(
      Suspense,
      { fallback: createElement("p", null, "buffered-fallback") },
      createElement(Later)
    );
    const response = await documentResponse(
      {},
      "<title>buffered</title>",
      tree,
      seed,
      "/client.js"
    );
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("buffered-resolved");
    expect(html).not.toContain("buffered-fallback");
  });

  test("keeps the seed, client script and nonce in the string document", async () => {
    const response = await documentResponse(
      {},
      "<title>buffered</title>",
      createElement("p", null, "buffered-body"),
      seed,
      "/client.js",
      200,
      "abc123"
    );
    const html = await response.text();
    const treeAt = html.indexOf("buffered-body");
    expect(treeAt).toBeGreaterThan(-1);
    expect(html.indexOf("window.__KWIVA__")).toBeLessThan(treeAt);
    expect(html.indexOf("/client.js")).toBeGreaterThan(treeAt);
    expect(html).toContain('<script nonce="abc123"');
  });

  test("emits html lang and body attributes when provided", async () => {
    const response = await documentResponse(
      { lang: "fr", bodyAttributes: 'class="app"' },
      "<title>shell</title>",
      createElement("p", null, "shell-body"),
      seed,
      "/client.js"
    );
    const html = await response.text();
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('<body class="app">');
  });
});
