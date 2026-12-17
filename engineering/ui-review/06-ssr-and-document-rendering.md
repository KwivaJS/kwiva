# 06 — SSR and Document Rendering

## 1. React rendering integration (verified)

- Engines are sealed: `react-dom/server` is imported only in
  `render/stream.ts` and `render/query-render.ts`; `react-dom/client` only in
  `navigation/hydration.ts` and `islands/hydrate.ts`.
- Server APIs used: `renderToReadableStream` (streaming and buffered via
  `new Response(stream).text()`), `renderToString` (query discovery).
- React elements are created with `createElement` in `pages/compose.ts`,
  `render/route.ts`, `render/suspense.tsx`, `navigation/boundaries.ts`.
- The renderer surface does not export raw React components except
  `ErrorBoundary`, `Suspense` and `StreamBoundary`; pages import `definePage`,
  not React DOM.
- Request isolation: one render per `renderRoute` call with per-render
  locals; the only module-level state in the render path is none (query client
  is created per render by the seam). Good.
- Suspense: supported and re-exported, but the framework does not insert a
  boundary around the page tree. Without a user boundary, a suspending tree
  blocks or errors the whole document.
- Error propagation: sync render errors are caught by `renderPageElement`;
  async/render errors go to React's `onError` (optional) or the stream error.

## 2. Rendering modes

| Mode                                | Support                     | Notes                                      |
| ----------------------------------- | --------------------------- | ------------------------------------------ |
| Static rendering / prerender        | **Missing**                 | every request executes the full pipeline   |
| Traditional buffered SSR            | Yes                         | default (`stream` falsy)                   |
| Streaming SSR                       | Yes                         | opt-in `stream: true`                      |
| Deferred / Suspense rendering       | Yes through user boundaries | early seed in prologue                     |
| Error rendering                     | Partial                     | HTML shell, no route-level server boundary |
| Partial rendering (client boundary) | Yes                         | local 400/404/500 boundaries on visits     |

Do not add more modes before the streaming error contract is fixed.

## 3. Streaming SSR (`render/stream.ts`)

Verified:

- Uses the Bun-specific Fizz build through `react-dom/server`.
- `streamPage` emits the prologue first (including the seed when
  `earlySeed`), pumps React's stream chunk by chunk, then appends the
  epilogue and closes.
- Consumer cancellation propagates to React's reader (`cancel()`).
- `onError` is forwarded to React.
- Shell failure (renderToReadableStream throws synchronously) is caught and
  returned as a complete 500 document with the error markup.

Weaknesses:

1. **Not truly incremental under backpressure.** The wrapper enqueues every
   chunk in an async `start()` loop regardless of the consumer's
   `desiredSize`; a slow client buffers the whole document in memory.
2. **Post-shell errors are swallowed.** `catch {}` in the pump loop closes
   the document with the epilogue; React may have emitted an incomplete tree.
   The status is already 200 and cannot be changed.
3. **No request cancellation.** `ctx.request.signal` is never connected to
   the render or the stream.
4. **No status decision point after the shell.** A page whose loader succeeds
   but whose render fails returns 200 with partial HTML.
5. **`onError` is optional and not wired by the controller.** `documentResponse`
   forwards it only if the caller passes it; `createPagesController` does not.
6. **Head metadata is resolved before the shell** (correct), but a
   `Suspense` fallback cannot contribute metadata later.

Verdict: genuine streaming, not production-grade streaming. The fixes are
narrow: signal threading, backpressure-aware pump, an explicit error contract
(status decided before shell; post-shell errors rendered as an in-document
error boundary with a client retry, which React already emits), and always
wiring `onError` to the app logger.

## 4. Document rendering

`render/document.ts` composes the shell as strings:

```
<!DOCTYPE html>
<html>
  <head>
    ${head}
  </head>
  <body>
    ${prologue}
    ... React body ...
    ${epilogue}
  </body>
</html>
```

Verified properties:

- Doctype present. `lang` absent. No body attributes. No `meta charset` or
  viewport unless the app's head provides them. No `<meta name="generator">`.
- Head is a raw HTML string assembled from `renderHead` + asset tags. Fields
  are escaped and allowlisted (`head-fields.ts`), but the API permits any raw
  string (`documentPrologue(head)`), so callers can inject markup.
- Seed script is emitted outside `#root` (correct for hydration), either in
  the prologue (`documentPrologueWithSeed`, used by streaming and buffered) or
  the epilogue (`omitSeed`).
- `serializeSeed` wraps `devalue.stringify(seed)` in JSON and escapes `<`,
  U+2028, U+2029. No `</script>` breakout. No size guard.
- Assets: entry script + global CSS. No modulepreload, preconnect, integrity.
- CSP: nonce is applied to every emitted script and passed to Fizz.
- Determinism: pure string composition; no randomness.

`renderErrorPage(status, message)` is a minimal standalone shell with the
client script; it always uses the default document.

`renderNotFound(url)` is another shell with a 404 status and a seed of
`{props:null, session:null}`.

## 5. Head manager

Merge rule (`head-merge.ts`):

- Page head is the base; for matched layouts root→deepest, the first layout
  providing `title`/`canonical`/`robots` fills only if the page did not set it.
- Layout `meta` entries are collected root→deepest, then the page's own meta.
- No deduplication by `name`/`property`, no title template, no `priority`
  field, no way to remove a server-emitted tag on the client.

Client twin (`navigation/head.ts`):

- `applyMeta` finds by name/property and updates content (idempotent for
  unique keys).
- `applyLink` finds by rel (+href except canonical), updates attributes.
- `applyJsonLd` removes all JSON-LD scripts and re-adds.
- Title set directly.
- Stale meta from the previous page is never removed (only updated when the
  new head contains the same key), so metadata accumulates across visits.

## 6. Response integration

- `renderRoute` returns a `Response` directly (documents, envelopes,
  redirects, 404s), then `scoped.apply` merges staged headers.
- Status: from `loaded.status` for control flow; 200 for documents even if a
  render error is masked.
- Headers: content-type only; staged headers from `ctx.header`/`setHeaders`
  are applied by the UI scope; the HTTP pipeline may apply its own staged
  headers separately (duplicate staging layer).
- No `Vary: Accept` despite content negotiation (critical).
- Cookies: staged `set-cookie` accumulates (good), but the HTTP pipeline's
  cookie handling also exists elsewhere; no duplication check was done here.
- Compression/security headers: owned by `@kwivajs/http`, not UI. Good.
- Request cancellation: not integrated.

## 7. Findings summary

Critical: missing `Vary: Accept`; session in seed.
High: streaming error/backpressure/cancellation; four-render query discovery;
missing request abort; head duplication across visits.
Medium: hard-coded document; no `lang`; protocol-relative URL acceptance;
masked server render errors; no prerender mode.
Low: `renderPage` deprecated duplicate entry.
