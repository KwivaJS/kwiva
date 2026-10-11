// string-template unit tests — interpolation, nesting, missing keys, escaping.

import { describe, expect, test } from "bun:test";

import { escapeHtml, renderString } from "./templates";

describe("templates", () => {
  test("interpolates top-level keys", () => {
    expect(renderString("Hello {{ name }}!", { name: "Ada" })).toBe(
      "Hello Ada!"
    );
  });

  test("resolves dotted paths and renders missing keys as empty", () => {
    expect(
      renderString("Hi {{ user.name }}, code {{ code }}.", {
        user: { name: "Ada" },
      })
    ).toBe("Hi Ada, code .");
  });

  test("escapes HTML special characters", () => {
    expect(escapeHtml("<a href=\"x\">&'y'</a>")).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;y&#39;&lt;/a&gt;"
    );
  });

  test("leaves templates without placeholders untouched", () => {
    expect(renderString("Welcome to Kwiva", {})).toBe("Welcome to Kwiva");
  });
});
