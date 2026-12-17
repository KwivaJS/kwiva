import { afterEach, describe, expect, test } from "bun:test";

import { runWithLocale } from "./locale-als";
import {
  currentLocale,
  getI18n,
  initI18n,
  resetI18n,
  setLocale,
} from "./runtime";

afterEach(() => resetI18n());

describe("i18n runtime", () => {
  test("requires initialization", () => {
    expect(() => getI18n()).toThrow(/not initialized/);
    expect(() => currentLocale()).toThrow(/not initialized/);
  });

  test("defaults to the configured locale and honors setLocale", async () => {
    await initI18n(
      { default: "en", supported: ["en", "fr"] },
      { catalogs: {} }
    );
    expect(currentLocale()).toBe("en");
    setLocale("fr");
    expect(currentLocale()).toBe("fr");
  });

  test("runWithLocale overrides and restores the ambient locale", async () => {
    await initI18n({ default: "en" }, { catalogs: {} });
    expect(runWithLocale("fr", () => currentLocale())).toBe("fr");
    expect(currentLocale()).toBe("en");
  });

  test("isolates concurrent async scopes", async () => {
    await initI18n({ default: "en" }, { catalogs: {} });
    const request = (locale: string, delay: number) =>
      runWithLocale(locale, async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        const first = currentLocale();
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [first, currentLocale()];
      });

    const [en, fr] = await Promise.all([request("en", 10), request("fr", 1)]);

    expect(en).toEqual(["en", "en"]);
    expect(fr).toEqual(["fr", "fr"]);
  });
});
