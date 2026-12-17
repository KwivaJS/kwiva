// Wave 3 UI features — assets, SEO, error pages, streaming, islands, scroll.

import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { definePage } from "./pages/define-page";
import { defineIsland, renderIsland } from "./islands";
import {
  assetTags,
  assetUrl,
  parseAssetManifest,
  renderErrorPage,
  renderHead,
  renderPage,
  robotsTxt,
  sitemap,
  streamPage,
} from "./index";
import { RouterEvents, mergePreserved } from "./navigation/navigation";
import { parseSeed } from "./navigation/hydration";
import { installScrollRestoration } from "./navigation/scroll";
import { serializeSeed } from "./render/document";
import type { HttpContext } from "@kwivajs/http";

function ctxFor(url: string): HttpContext {
  return {
    request: new Request(url),
    params: {},
    session: null,
  } as unknown as HttpContext;
}

describe("asset manifest", () => {
  test("resolves hashed entry + styles", () => {
    const manifest = parseAssetManifest({
      entry: "client",
      files: { "client.js": "/assets/client-a1.js", "app.css": "/a.css" },
      css: ["/a.css"],
    });
    expect(assetUrl(manifest, "client.js")).toBe("/assets/client-a1.js");
    const tags = assetTags(manifest);
    expect(tags.head).toContain('<link rel="stylesheet" href="/a.css">');
    expect(tags.script).toBe("/assets/client-a1.js");
  });

  test("rejects malformed manifests", () => {
    expect(() => parseAssetManifest(null)).toThrow(TypeError);
    expect(() => parseAssetManifest({ files: { x: 1 } })).toThrow(TypeError);
  });
});

describe("SEO", () => {
  test("sitemap includes absolute urls and metadata", () => {
    const xml = sitemap(
      ["/", { path: "/posts", priority: 0.8, changefreq: "daily" }],
      { origin: "https://example.com/" }
    );
    expect(xml).toContain("<loc>https://example.com/</loc>");
    expect(xml).toContain("<loc>https://example.com/posts</loc>");
    expect(xml).toContain("<priority>0.8</priority>");
    expect(xml).toContain("<changefreq>daily</changefreq>");
  });

  test("robots points at the sitemap", () => {
    expect(
      robotsTxt({
        disallow: ["/admin"],
        sitemap: "https://example.com/sitemap.xml",
      })
    ).toBe(
      "User-agent: *\nDisallow: /admin\n\nSitemap: https://example.com/sitemap.xml\n"
    );
  });

  test("head emits canonical, robots, and JSON-LD", async () => {
    const page = definePage({
      render: () => null,
      head: {
        canonical: "https://example.com/posts",
        robots: "noindex",
        jsonLd: { "@type": "Article", name: "</script>" },
      },
    });
    const html = await (
      await renderPage(page, ctxFor("http://localhost/posts"))
    ).text();
    expect(html).toContain(
      '<link rel="canonical" href="https://example.com/posts">'
    );
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("application/ld+json");
    expect(html).not.toContain('</script>"');
  });

  test("head URL policy rejects protocol-relative URLs", () => {
    const html = renderHead(
      {
        canonical: "//evil.com/posts",
        link: [{ rel: "stylesheet", href: "//evil.com/app.css" }],
      },
      "/posts"
    );
    expect(html).not.toContain("//evil.com");
  });
});

describe("error + streaming", () => {
  test("renderErrorPage escapes the message", async () => {
    const res = renderErrorPage(500, "<boom>", { detail: "stack" });
    expect(res.status).toBe(500);
    const html = await res.text();
    expect(html).toContain("&lt;boom&gt;");
    expect(html).toContain("<pre>stack</pre>");
  });

  test("streams a document with the hydration seed", async () => {
    const page = definePage({
      load: () => ({ name: "Kwiva" }),
      render: ({ name }: { name: string }) => createElement("p", null, name),
    });
    const res = await renderPage(page, ctxFor("http://localhost/"), {
      stream: true,
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("<p>Kwiva</p>");
    expect(html).toContain('"__devalue":');
  });

  test("streamPage appends the client script after the tree", async () => {
    const res = await streamPage({
      head: "<title>S</title>",
      tree: createElement("span", null, "body"),
      seed: { props: null, session: null },
      clientScript: "/app.js",
    });
    const html = await res.text();
    expect(html).toContain('<div id="root"><span>body</span>');
    expect(html).toContain('src="/app.js"');
  });
});

describe("islands + scroll restoration", () => {
  test("renderIsland emits a marker with props", () => {
    const Counter = defineIsland(
      ({ start }: { start?: number }) =>
        createElement("button", null, String(start ?? 0)),
      { name: "counter", hydrate: "visible", defaultProps: { start: 1 } }
    );
    const html = renderToStaticMarkup(renderIsland(Counter));
    expect(html).toContain('data-kwiva-island="counter"');
    expect(html).toContain('data-kwiva-hydrate="visible"');
    expect(html).toContain("&quot;start&quot;:1");
  });

  test("starts fresh pages at the top and restores visited offsets", () => {
    const offsets = new Map<string, string>();
    const storage = {
      getItem: (key: string) => offsets.get(key) ?? null,
      setItem: (key: string, value: string) => {
        offsets.set(key, value);
      },
    };
    let scrolled = -1;
    const target = {
      scrollY: 120,
      scrollTo: (options: { top: number }) => {
        scrolled = options.top;
      },
    };
    const location = { pathname: "/posts", origin: "http://localhost" };
    const previousWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { location };
    const previousRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((fn: () => void) => {
      fn();
      return 1;
    }) as typeof requestAnimationFrame;
    try {
      const events = new RouterEvents();
      const dispose = installScrollRestoration(events, {
        storage,
        target: target as unknown as Pick<Window, "scrollTo" | "scrollY">,
      });
      events.emit("start", { url: "/posts" });
      events.emit("finish", { url: "/posts" });
      expect(scrolled).toBe(120);

      location.pathname = "/other";
      events.emit("finish", { url: "/other" });
      expect(scrolled).toBe(0);
      dispose();
    } finally {
      (globalThis as { window?: unknown }).window = previousWindow;
      globalThis.requestAnimationFrame = previousRaf;
    }
  });
});

describe("hydration seed", () => {
  test("round-trips rich values through devalue", () => {
    const seed = {
      props: { at: new Date("2026-01-02T03:04:05Z"), count: 10n },
      session: null,
      url: "/posts",
      component: "/posts/:id",
    };
    const encoded = JSON.parse(serializeSeed(seed)) as Record<string, string>;
    expect(typeof encoded["__devalue"]).toBe("string");
    const decoded = parseSeed(encoded);
    expect(decoded.props).toEqual(seed.props);
    expect(decoded.url).toBe("/posts");
  });

  test("accepts legacy JSON seeds", () => {
    const seed = { props: { name: "Ada" }, session: null };
    expect(parseSeed(seed)).toEqual(seed);
  });
});

describe("soft navigation", () => {
  test("fresh server props override preserved keys", () => {
    expect(mergePreserved({ kept: 1, stale: 2 }, { fresh: 3 }, true)).toEqual({
      kept: 1,
      stale: 2,
      fresh: 3,
    });
  });
});

describe("asset URLs", () => {
  test("rejects non-http(s) stylesheets and scripts", () => {
    const manifest = parseAssetManifest({
      files: { "client.js": "javascript:alert(1)" },
      css: ["javascript:alert(1)", "/safe.css"],
    });
    const tags = assetTags(manifest, "client.js");
    expect(tags.script).toBeUndefined();
    expect(tags.head).not.toContain("javascript:");
    expect(tags.head).toContain("/safe.css");
  });
});

afterEach(() => {
  // No global DOM state is retained by these tests.
});
