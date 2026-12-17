import { afterEach, describe, expect, test } from "bun:test";

import { currentLocale, initI18n, resetI18n } from "../runtime";
import { parseAcceptLanguage } from "./accept-language";
import { localeFromRequest } from "./locale-from-request";
import {
  localeMiddleware,
  type LocaleMiddlewareContext,
} from "./locale-middleware";

const config = { default: "en", supported: ["en", "fr", "pt-BR"] };

afterEach(() => resetI18n());

describe("parseAcceptLanguage", () => {
  test("orders tags by quality and keeps header order on ties", () => {
    expect(parseAcceptLanguage("fr-CA, en;q=0.8, fr;q=0.9")).toEqual([
      { tag: "fr-CA", quality: 1 },
      { tag: "fr", quality: 0.9 },
      { tag: "en", quality: 0.8 },
    ]);
  });

  test("handles empty and zero-quality ranges", () => {
    expect(parseAcceptLanguage(undefined)).toEqual([]);
    expect(parseAcceptLanguage("de;q=0, en")).toEqual([
      { tag: "en", quality: 1 },
    ]);
  });
});

describe("localeFromRequest", () => {
  test("matches the Accept-Language header", () => {
    expect(
      localeFromRequest(
        { headers: new Headers({ "accept-language": "fr-CA, en;q=0.5" }) },
        config
      )
    ).toBe("fr");
  });

  test("tries later header ranges when the first does not match", () => {
    expect(
      localeFromRequest(
        { headers: new Headers({ "accept-language": "de, pt-br;q=0.8" }) },
        config
      )
    ).toBe("pt-BR");
  });

  test("falls through header → cookie → query in the configured order", () => {
    const request = {
      headers: new Headers({
        "accept-language": "de",
        cookie: "locale=fr",
      }),
      url: "https://example.com/?locale=pt-BR",
    };
    expect(localeFromRequest(request, config)).toBe("fr");
    expect(
      localeFromRequest(request, {
        ...config,
        resolve: ["query", "cookie", "header"],
      })
    ).toBe("pt-BR");
  });

  test("honors custom cookie and query names", () => {
    const request = {
      headers: new Headers({ cookie: "lang=fr" }),
      url: "/?lang=pt-BR",
    };
    expect(
      localeFromRequest(request, {
        ...config,
        cookie: "lang",
        query: "lang",
        resolve: ["cookie"],
      })
    ).toBe("fr");
    expect(
      localeFromRequest(request, {
        ...config,
        query: "lang",
        resolve: ["query"],
      })
    ).toBe("pt-BR");
  });

  test("falls back to fallback then default", () => {
    expect(localeFromRequest(undefined, { ...config, fallback: "fr" })).toBe(
      "fr"
    );
    expect(
      localeFromRequest(
        { headers: new Headers({ "accept-language": "de" }) },
        config
      )
    ).toBe("en");
  });
});

describe("localeMiddleware", () => {
  test("resolves, runs in scope and returns next's result", async () => {
    const seen: string[] = [];
    const middleware = localeMiddleware(config);
    const result = await middleware.step(
      { request: { headers: new Headers({ "accept-language": "fr" }) } },
      async () => {
        seen.push(currentLocale());
        await Promise.resolve();
        seen.push(currentLocale());
        return 42;
      }
    );

    expect(result).toBe(42);
    expect(seen).toEqual(["fr", "fr"]);
    expect(() => currentLocale()).toThrow(/not initialized/);
  });

  test("uses the initialized runtime config when config is omitted", async () => {
    await initI18n({ default: "en", supported: ["fr"] }, { catalogs: {} });
    const middleware = localeMiddleware();
    expect(
      middleware.step(
        { request: { headers: new Headers({ "accept-language": "fr" }) } },
        () => currentLocale()
      )
    ).toBe("fr");
  });

  test("decorates the context with the resolved locale", () => {
    const ctx: LocaleMiddlewareContext = {
      request: { headers: new Headers({ "accept-language": "fr" }) },
    };
    localeMiddleware(config).step(ctx, () => undefined);
    expect(ctx.locale).toBe("fr");
  });
});
