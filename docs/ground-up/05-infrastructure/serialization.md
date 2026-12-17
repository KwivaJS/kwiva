# Serialization

> How values become bytes on the wire, consistently across HTTP, SSR, SSE, WebSocket,
> CLI and the client.

## 1. Principles

1. Native `Response` is the output; the framework shapes values, not sockets.
2. One JSON encoding rule for every path.
3. What is serialized is explicit (resources), never "whatever is enumerable".
4. Wire formats are versioned where they cross a process boundary (SSR seed).

## 2. Response kinds

| Kind       | Helper                               | Content-Type                    |
| ---------- | ------------------------------------ | ------------------------------- |
| JSON       | `ctx.json(value, init?)`             | `application/json`              |
| Text       | `ctx.text(body)`                     | `text/plain; charset=utf-8`     |
| HTML       | `ctx.html(body)`                     | `text/html; charset=utf-8`      |
| Redirect   | `ctx.redirect(path, status?)`        | none (Location)                 |
| No content | `ctx.noContent()`                    | none (204)                      |
| File       | `ctx.file(path/Blob)`                | from Bun.file                   |
| Stream     | `ctx.stream(setup)` / ReadableStream | `text/event-stream` or declared |
| Error      | error boundary                       | `application/json`              |

## 3. JSON encoding rules

- `Date` → ISO 8601 string.
- `bigint` → policy decision: string (safe default) or number when declared.
- `undefined` object keys → omitted; `undefined` array items → `null`.
- `Map`/`Set` → arrays/objects only through an explicit transform.
- Class instances → `toJSON()` (models use a resource serializer).
- Cycles → throw a serialization error (500), never hang.
- No HTML escaping in JSON; SSR seeds are escaped separately.

## 4. Model serialization

```ts
const post = await Post.findOrFail(id);
return ctx.json(PostResource.make(post));
```

- Resources declare fields, relations and computed values.
- Hidden/visible rules are applied by the model's `toJSON`, but a resource is the recommended boundary.
- Relations serialize only when loaded.
- Pagination uses one envelope:

```json
{ "data": [...], "meta": { "page": 1, "perPage": 20, "total": 42, "lastPage": 3 } }
```

## 5. Headers

- One staged map per request, merged once at the end.
- `set-cookie` and `vary` accumulate; other headers replace.
- Header helpers are typed (`ctx.header(name, value)`).
- Cookies are written only through the cookie helper (see `authentication.md`).

## 6. Contract shaping

```
handler value
  → contract.transform
  → output validation (dev / opt-in)
  → status
  → staged headers
  → Response
```

If a contract declares a status, the body is always JSON (except 204).
If headers are staged, the value is wrapped in `Response.json` rather than changing
the content type implicitly.

## 7. SSR seed

- Serialized with a structured serializer (devalue) that preserves dates/maps.
- Inlined into the document as `window.__KWIVA_SEED__`.
- Escaped for `<`, `>`, `&`, `\u2028`, `\u2029` to prevent script injection.
- Versioned (`{ v: 2, ... }`) so server/client can evolve independently.

## 8. SSE frames

```
id: <n>
event: <name>
data: <json>
\n
```

One JSON payload per frame; heartbeat is a comment (`: ping`). `Last-Event-ID` is
exposed to the handler.

## 9. WebSocket frames

JSON-encoded objects by default; binary frames passed as `Uint8Array`. Message
schemas validate incoming frames (greenfield).

## 10. Client decoding

The client receives the same JSON; error bodies map to `ClientError`. Date
revival is opt-in per route (the client does not guess).

## 11. Compression and caching

- Compression is the server's concern (`Bun.serve` / reverse proxy); the framework does not reimplement it.
- `ETag`/`Cache-Control` are set by handlers or middleware; static assets use Bun's file metadata.

## 12. Rules

- No ad-hoc `JSON.stringify` in framework runtime outside the serializer.
- No `Response` construction outside the response helpers and the error boundary.
- No unescaped SSR seed.
- No implicit content-type changes.
