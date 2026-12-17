import { describe, expect, test } from "bun:test";

import { themeScript } from "./theme-provider";

describe("themeScript", () => {
  test("applies the stored theme before paint", () => {
    const script = themeScript();
    expect(script).toContain('localStorage.getItem("kwiva.theme")');
    expect(script).toContain('classList.toggle("dark"');
    expect(script).toContain('matchMedia("(prefers-color-scheme: dark)")');
  });

  test("honours the configured default and other stored preferences", () => {
    const script = themeScript("dark");
    expect(script).toContain('||"dark"');
    expect(script).toContain('"kwiva.density"');
    expect(script).toContain('"kwiva.contrast"');
    expect(script).toContain('"kwiva.rtl"');
  });

  test("never breaks the document when storage is unavailable", () => {
    expect(themeScript()).toContain("catch(e){}");
  });
});
