import { defineConfig } from "@kwivajs/core";
import { localeMiddleware } from "@kwivajs/i18n";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
} from "#/app/auth";

// `pages` — server-only middleware for discovered page patterns (ADR-0013).
// Page modules stay isomorphic; locale and session/auth guards are attached
// here at boot, keyed by the page pattern.
export default defineConfig({
  middleware: (pattern: string) => {
    const locale = localeMiddleware();
    if (pattern === "/login" || pattern === "/register") return [locale];
    return pattern === "/"
      ? [locale, LoadSessionMiddleware]
      : [locale, LoadSessionMiddleware, EnsureAuthenticatedMiddleware];
  },
});
