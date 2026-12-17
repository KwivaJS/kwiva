import { defineConfig } from "@kwivajs/core";
import { validateLocaleConfig } from "@kwivajs/i18n";

// Catalogs live in src/lang/<locale>/*.ts; the boot seam initializes them and
// the page middleware resolves the request locale (header → cookie → query).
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
