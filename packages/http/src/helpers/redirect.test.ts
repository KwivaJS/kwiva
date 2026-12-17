import { describe, expect, test } from "bun:test";
import { KwivaError, runWithRequest } from "@kwivajs/core";

import { away, back, redirect } from "./index";

describe("HTTP helpers", () => {
  test("redirect requires a request scope", () => {
    expect(() => redirect("/home")).toThrow(KwivaError);
  });

  test("redirect/back/away mirror ctx.redirect", () => {
    const request = new Request("http://localhost/inbox", {
      headers: { referer: "http://localhost/previous" },
    });
    runWithRequest(request, () => {
      expect(redirect("/home").headers.get("location")).toBe("/home");
      expect(redirect("/home", 301).status).toBe(301);
      expect(back().headers.get("location")).toBe("http://localhost/previous");
      expect(away("https://example.com").headers.get("location")).toBe(
        "https://example.com"
      );
    });
    const noReferer = new Request("http://localhost/inbox");
    runWithRequest(noReferer, () => {
      expect(back("/fallback").headers.get("location")).toBe("/fallback");
    });
  });
});
