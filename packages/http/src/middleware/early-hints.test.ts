import { describe, expect, test } from "bun:test";

import { earlyHints, type EarlyHintsLinks } from "./early-hints";
import type { HttpContext } from "../pipeline/context";

function ctxFor(url = "http://localhost/page"): HttpContext {
  return { request: new Request(url) } as unknown as HttpContext;
}

async function run(
  links: EarlyHintsLinks,
  url?: string
): Promise<{ staged: Record<string, string>; continued: boolean }> {
  const staged: Record<string, string> = {};
  const ctx = {
    ...ctxFor(url),
    header(name: string, value: string) {
      staged[name] = value;
    },
  } as unknown as HttpContext;
  let continued = false;
  await earlyHints(links).step(ctx, () => {
    continued = true;
    return "continued";
  });
  return { staged, continued };
}

describe("earlyHints", () => {
  test("stages static links as one preload header", async () => {
    const { staged, continued } = await run(["/app.js", "/app.css"]);
    expect(staged["Link"]).toBe(
      "</app.js>; rel=preload, </app.css>; rel=preload"
    );
    expect(continued).toBe(true);
  });

  test("resolves links from the request context", async () => {
    const { staged } = await run(
      (ctx) => [`/assets${new URL(ctx.request.url).pathname}`],
      "http://localhost/page"
    );
    expect(staged["Link"]).toBe("</assets/page>; rel=preload");
  });

  test("passes preformatted link values through", async () => {
    const { staged } = await run([
      "</font.woff2>; rel=preload; as=font",
      " /hero.png ",
    ]);
    expect(staged["Link"]).toBe(
      "</font.woff2>; rel=preload; as=font, </hero.png>; rel=preload"
    );
  });

  test("stages nothing for an empty list", async () => {
    const { staged, continued } = await run([]);
    expect(staged["Link"]).toBeUndefined();
    expect(continued).toBe(true);
  });
});
