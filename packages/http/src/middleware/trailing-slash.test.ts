import { describe, expect, test } from "bun:test";

import { trailingSlash, type TrailingSlashOptions } from "./trailing-slash";
import type { HttpContext } from "../pipeline/context";

function ctxFor(url: string): HttpContext {
  return { request: new Request(url) } as unknown as HttpContext;
}

async function run(
  url: string,
  options?: TrailingSlashOptions
): Promise<{ result: unknown; continued: boolean }> {
  let continued = false;
  const result = await trailingSlash(options).step(ctxFor(url), () => {
    continued = true;
    return "continued";
  });
  return { result, continued };
}

describe("trailingSlash", () => {
  test("trims a trailing slash and preserves the query string", async () => {
    const { result } = await run("http://localhost/about/?page=2");
    const response = result as Response;
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/about?page=2");
  });

  test("leaves the root path alone", async () => {
    const { continued } = await run("http://localhost/");
    expect(continued).toBe(true);
  });

  test("continues when the pathname already matches", async () => {
    const { continued } = await run("http://localhost/about");
    expect(continued).toBe(true);
  });

  test("adds a trailing slash in add mode", async () => {
    const { result } = await run("http://localhost/about?x=1", {
      mode: "add",
    });
    const response = result as Response;
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/about/?x=1");
  });

  test("honours a custom redirect status", async () => {
    const { result } = await run("http://localhost/about/", { status: 301 });
    expect((result as Response).status).toBe(301);
  });
});
