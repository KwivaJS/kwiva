// useLocale — the locale the client was configured with, for UI formatting.

import { clientLocale } from "../client";

/**
 * BCP 47 locale for the current client, falling back to the document
 * language (when rendered) and then to `fallback`.
 */
export function useLocale(fallback = "en"): string {
  const configured = clientLocale();
  if (configured !== undefined) return configured;
  if (typeof document !== "undefined" && document.documentElement.lang !== "") {
    return document.documentElement.lang;
  }
  return fallback;
}
