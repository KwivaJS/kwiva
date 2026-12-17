# 12 — Security and Isolation

## 1. XSS and HTML injection

Verified controls:

- Application content is rendered through React (escaped).
- Head values are escaped with `@kwivajs/core/html` and attribute names are
  allowlisted (`render/head-fields.ts`).
- JSON-LD payloads escape `<` (`serializeJsonLd`).
- The seed script escapes `<`, U+2028 and U+2029 (`render/document.ts:24-30`).
- Island props are React-escaped attributes.
- Asset URLs are scheme-filtered (`assets.ts:64-67`).

Residual risks:

1. **Raw head strings.** `documentPrologue(head)`, `renderDocument({head})`,
   `streamPage({head})` accept arbitrary markup. Documented as trusted input,
   but the public API gives no type-level distinction between trusted and
   escaped head content.
2. **Protocol-relative URLs.** `isSafeHeadUrl` accepts `//evil.com`
   (`head-fields.ts:33-35`), so canonical/link fields can point off-origin.
3. **JSON-LD with U+2028/2029** is not escaped; these are legal in JSON and in
   script data, so no injection, but worth noting.
4. **`dangerouslySetInnerHTML`** is not used by the framework; app code can
   still use it.
5. **`renderErrorPage` message/detail** are escaped; title escaped. Good.
6. **404 shell** escapes the URL. Good.

## 2. Script serialization and seed injection

- `<` escaping prevents `</script>` breakout. Verified.
- devalue output can contain `<!--`? `<` is escaped, so no.
- No `type="application/json"` isolation: the seed is executable JS assignment
  (`window.__KWIVA__ = ...`). With a CSP nonce it is allowed; without CSP it is
  inline script. A JSON script tag would be safer (no execution) and parseable.
- No size limit on the seed (DoS / history quota).

## 3. Attribute and URL injection

- Head `link` attributes are allowlisted keys with escaped values.
- `redirect()` accepts any string and the document path emits it as
  `Location` verbatim → **open redirect** if user input reaches it. The client
  normalizes to same-origin, so behavior differs.
- `assetTags`/`assetUrl` accept manifest values filtered by scheme, but the
  manifest is trusted build output.
- Page `params` are decoded values; when interpolated into hrefs by
  `compileHref` they are `encodeURIComponent`-encoded. Good.

## 4. Path traversal and route confusion

- `derivePageRoute` and the matcher operate on URL pathnames, not filesystem
  paths, at request time. No traversal at runtime.
- Codegen scans filesystem paths under fixed roots; no user input.
- `decodeSegments` decodes `%2F` into a segment value containing `/`. A param
  such as `id = "a/b"` is then interpolated into links (`encodeURIComponent`
  re-encodes to `a%2Fb`). Mostly consistent, but consumers that split params
  can be confused. Normalize and reject encoded separators, or document.
- Case sensitivity: routes are case-sensitive; a case-insensitive filesystem
  can host files whose names differ only by case and produce colliding routes
  (duplicate detection catches identical patterns only).
- Trailing slash: `/posts` and `/posts/` both match. Canonical URL handling is
  the app's job.

## 5. Request context, session and tenant leakage

- **Session serialized into every document/envelope** (`route-envelope.ts`).
  The `Session` type is open-ended; no redaction. This is the most serious
  identity risk: an app adding `stripeToken` or `role` to the session ships it
  to the browser. (Role may be intended; secrets are not.)
- Session is never refreshed from later envelopes on the client, so a stale
  session persists after logout until reload.
- Route cache identity is `userId:sessionId`; a tenant resolved from headers
  or a search param is not part of the key → a tenant switch can serve another
  tenant's cached envelope (browser cache poisoning of the app's own data).
- History snapshots persist page data after navigation (and after logout until
  the entry is replaced) in `history.state`.
- Prefetch executes loaders with the user's authority; no cross-user risk
  (same cookies), but side effects can be triggered by hover.

## 6. CSRF, CSP, integrity

- CSRF: pages are GET-only, so the UI itself has no state-changing surface.
  Forms must use `@kwivajs/http` routes, which own CSRF middleware. There is no
  integration between page forms and CSRF tokens.
- CSP: nonce threading is correct for framework-emitted scripts and Fizz's
  inline scripts; raw head strings are the caller's responsibility. No CSP
  by default (http middleware owns it).
- SRI: not supported in the asset manifest.
- Sensitive env in browser bundles: no build-time scan; loaders run on the
  server, but a page module that reads `process.env` at import/render time in
  a component would be bundled. Convention-based, not enforced.

## 7. Error leakage

- Envelope errors carry no server message (safe but unhelpful).
- HTML 500 pages from the HTTP layer may include stack traces in dev;
  `renderErrorPage` escapes messages and only shows `detail` when the caller
  passes it.
- Streaming post-shell errors are swallowed (safe from leakage, bad for
  observability).

## 8. SSRF

- The framework performs no outbound requests from loaders or rendering.
- `fetchEnvelope` (browser) fetches only app-relative targets; `Link` does not
  intercept cross-origin.
- Query discovery issues in-process calls to the app server, not arbitrary
  URLs.
- No SSRF surface was found in `@kwivajs/ui` itself.

## 9. Severity summary

| Risk                                     | Severity            | Evidence                       |
| ---------------------------------------- | ------------------- | ------------------------------ |
| Session serialized to browser            | High                | `route-envelope.ts:64-117`     |
| Missing `Vary: Accept` (cache poisoning) | High                | `route.ts:50`, no vary staging |
| Tenant not in cache key                  | High                | `cache.ts:45-98`               |
| Open redirect via `redirect()`           | Medium              | `route.ts:218-223`             |
| Protocol-relative head URLs              | Medium              | `head-fields.ts:33`            |
| Seed as executable inline script         | Medium              | `document.ts:24-30`            |
| No SRI                                   | Low/Medium          | `assets.ts`                    |
| Error identity loss                      | Medium (not a leak) | `route-envelope.ts:88`         |
| `%2F` decoding                           | Low                 | `match.ts:19-29`               |
