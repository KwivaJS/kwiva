// Security headers middleware: HSTS, content-type sniffing, frame policy,
// referrer policy, and permissions policy. Each header can be overridden or
// disabled (`false`) per option.

import { defineMiddleware, type Middleware } from "./define-middleware";

/** A header value, or `false` to leave the header out. */
export type SecureHeaderValue = string | false;

export interface SecureHeadersOptions {
  hsts?: SecureHeaderValue;
  contentTypeOptions?: SecureHeaderValue;
  frameOptions?: SecureHeaderValue;
  referrerPolicy?: SecureHeaderValue;
  permissionsPolicy?: SecureHeaderValue;
}

const DEFAULTS = {
  hsts: "max-age=31536000; includeSubDomains",
  contentTypeOptions: "nosniff",
  frameOptions: "DENY",
  referrerPolicy: "strict-origin-when-cross-origin",
  permissionsPolicy: "camera=(), microphone=(), geolocation=()",
} as const;

const HEADERS: ReadonlyArray<[keyof SecureHeadersOptions, string]> = [
  ["hsts", "Strict-Transport-Security"],
  ["contentTypeOptions", "X-Content-Type-Options"],
  ["frameOptions", "X-Frame-Options"],
  ["referrerPolicy", "Referrer-Policy"],
  ["permissionsPolicy", "Permissions-Policy"],
];

/** Define a security-headers middleware (production defaults). */
export function secureHeaders(options: SecureHeadersOptions = {}): Middleware {
  return defineMiddleware((ctx, next) => {
    for (const [key, name] of HEADERS) {
      const value = options[key] ?? DEFAULTS[key];
      if (value !== false) ctx.header(name, value);
    }
    return next();
  });
}
