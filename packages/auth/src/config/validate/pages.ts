// Auth page configuration validation: paths, screens, redirects, branding.

import {
  assertKnownKeys,
  checkBoolean,
  checkRecord,
  checkStringArray,
  fail,
} from "./helpers";

const PAGE_KEYS = [
  "login",
  "register",
  "forgotPassword",
  "resetPassword",
  "verifyEmail",
  "twoFactor",
  "acceptInvite",
] as const;

const REDIRECT_KEYS = [
  "afterLogin",
  "afterLogout",
  "afterVerify",
  "afterReset",
] as const;
const PAGES_KEYS: ReadonlySet<string> = new Set([
  "enabled",
  "layout",
  "paths",
  "screens",
  "social",
  "redirects",
  "branding",
]);
const BRANDING_KEYS: ReadonlySet<string> = new Set([
  "title",
  "logo",
  "terms",
  "privacy",
]);

function localPaths(
  record: Record<string, unknown>,
  keys: readonly string[],
  path: string
): void {
  const seen = new Set<string>();
  for (const key of keys) {
    const value = record[key];
    if (
      typeof value !== "string" ||
      !value.startsWith("/") ||
      value.startsWith("//")
    ) {
      fail(`${path}.${key}`, 'a local path starting with "/"', value);
    }
    if (seen.has(value)) fail(`${path}.${key}`, "a unique path", value);
    seen.add(value);
  }
}

export function checkAuthPages(value: unknown): void {
  if (value === undefined) return;
  const pages = checkRecord(value, "auth.pages");
  if (pages === undefined) return;
  assertKnownKeys(pages, PAGES_KEYS, "auth.pages");
  checkBoolean(pages["enabled"], "auth.pages.enabled");
  if (
    pages["layout"] !== undefined &&
    pages["layout"] !== "split" &&
    pages["layout"] !== "card"
  ) {
    fail("auth.pages.layout", '"split" or "card"', pages["layout"]);
  }
  const paths = checkRecord(pages["paths"], "auth.pages.paths");
  if (paths !== undefined) {
    assertKnownKeys(paths, new Set(PAGE_KEYS), "auth.pages.paths");
    localPaths(paths, PAGE_KEYS, "auth.pages.paths");
  }
  const screens = checkRecord(pages["screens"], "auth.pages.screens");
  if (screens !== undefined) {
    assertKnownKeys(screens, new Set(PAGE_KEYS), "auth.pages.screens");
    for (const key of PAGE_KEYS)
      checkBoolean(screens[key], `auth.pages.screens.${key}`);
  }
  if (pages["social"] !== undefined)
    checkStringArray(pages["social"], "auth.pages.social");
  const redirects = checkRecord(pages["redirects"], "auth.pages.redirects");
  if (redirects !== undefined) {
    assertKnownKeys(redirects, new Set(REDIRECT_KEYS), "auth.pages.redirects");
    localPaths(redirects, REDIRECT_KEYS, "auth.pages.redirects");
  }
  const branding = checkRecord(pages["branding"], "auth.pages.branding");
  if (branding !== undefined) {
    assertKnownKeys(branding, BRANDING_KEYS, "auth.pages.branding");
    for (const key of ["title", "logo", "terms", "privacy"]) {
      if (branding[key] === undefined) continue;
      if (typeof branding[key] !== "string") {
        fail(`auth.pages.branding.${key}`, "a string", branding[key]);
      }
    }
  }
}
