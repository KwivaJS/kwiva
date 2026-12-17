# @kwivajs/i18n

Translations for Kwiva: file-based catalogs, a locale config section, an
ambient locale scope, pluralization, and request locale resolution.

The package has no third-party runtime dependencies; catalogs are plain
TypeScript records loaded with Bun's glob and TS import support, and locale
matching uses the platform's built-in `Intl` APIs.

## Install

```bash
bun add @kwivajs/i18n
```

## Quick start

Catalogs live in the app under `src/lang/<locale>/<namespace>.ts` and
default-export a nested record:

```ts
// src/lang/en/messages.ts
export default {
  messages: {
    welcome: "Welcome, :name!",
    apples: { one: "One apple", other: ":count apples" },
  },
};
```

Dot keys are flattened (`messages.welcome`). A leaf is a string, or a record
keyed by plural category (`{ zero, one, two, few, many, other }`) with `other`
present. Namespace files are merged per locale in sorted path order; a missing
catalog folder yields empty catalogs.

```ts
import { loadCatalogs } from "@kwivajs/i18n";

const catalogs = await loadCatalogs(process.cwd()); // src/lang/**
```

## Configuration

```ts
// src/config/locale.ts
import { defineConfig } from "@kwivajs/core";
import { validateLocaleConfig } from "@kwivajs/i18n";

export default defineConfig(
  validateLocaleConfig({
    default: "en",
    supported: ["en", "pt-BR"],
    fallback: "en",
    catalogs: "src/lang",
    resolve: ["header", "cookie", "query"],
    cookie: "locale",
    query: "locale",
  })
);
```

`validateLocaleConfig(section)` normalizes locale tags and throws a
`TypeError` naming the offending field (`locale.supported[0]`, …).

## Runtime

```ts
import {
  choice,
  currentLocale,
  initI18n,
  runWithLocale,
  translator,
  __,
} from "@kwivajs/i18n";

await initI18n(
  { default: "en", supported: ["en", "pt-BR"] },
  { root: process.cwd() }
);

__("messages.welcome", { name: "Ada" }); // "Welcome, Ada!"
choice("messages.apples", 3); // "3 apples"

runWithLocale("pt-BR", () => currentLocale()); // "pt-BR"

const t = translator("pt-BR"); // bound translate function
t("messages.welcome", { name: "Ada" });
```

Lookup order is requested locale → `fallback` → `default` → the key itself.
Missing keys are silent by default; pass `debug: true` or `onMissing` to
`initI18n` to report each missing key once.

## Request resolution

```ts
import { localeFromRequest, localeMiddleware } from "@kwivajs/i18n";

const locale = localeFromRequest(request, config);

const middleware = localeMiddleware(config);
// pipeline: middleware.step(ctx, next)
```

`resolve` decides the order (default `header`, `cookie`, `query`).
`Accept-Language` is parsed locally (q-values, ties by header order) and each
candidate is matched against `supported`: exact tag, same base language, then a
regional variant. The middleware is structurally typed (`{ step(ctx, next) }`)
and does not import `@kwivajs/http`.

## What you get

- File-based catalog loading and flattening (`loadCatalogs`, `flattenCatalog`,
  `isPluralForms`).
- Locale config validation and normalization (`validateLocaleConfig`,
  `normalizeLocale`, `supportedLocales`, `matchLocale`, `localeChain`).
- Ambient locale scope (`initI18n`, `getI18n`, `resetI18n`, `setLocale`,
  `currentLocale`, `runWithLocale`, `ambientLocale`).
- Translation (`translate`, `trans`, `__`, `choice`, `translator`,
  `interpolate`, `hasTranslation`).
- Pluralization (`pluralCategory`, `pluralRules`, `selectPlural`) and request
  resolution (`parseAcceptLanguage`, `localeFromRequest`, `localeMiddleware`).

## How it fits

`@kwivajs/i18n` has no `@kwivajs/*` dependencies, so it can be used standalone.
`@kwivajs/ui` resolves the request locale while rendering, `@kwivajs/cli`
exposes locale config, and `@kwivajs/testing` boots it for in-process tests.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Internationalization](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/15-i18n.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md)
