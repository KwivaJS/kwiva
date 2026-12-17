# HTTP engine

> The greenfield design of Kwiva's HTTP layer. Independent of the current
> implementation; the current-vs-proposed verdict lives in `08-current-vs-greenfield/`.

## 1. Responsibility

Turn a Bun HTTP request into a Response through exactly one compiled dispatch
path, with typed validation, a small request context, one error contract, and
no per-request work that could have been done at startup.

Non-responsibilities: application composition, database, auth, jobs. They
attach through units and hooks, never through the HTTP hot path.

## 2. Runtime foundation

Kwiva's HTTP engine sits directly on `Bun.serve`:

- `Bun.serve({ fetch, websocket, ...limits })` owns the socket, keep-alive,
  HTTP parsing, and TLS.
- The handler receives the native `Request`; it returns a native `Response`.
- Bun-specific capabilities are used directly where they are the best tool:
  `server.requestIP()` for the peer address, `server.upgrade()` for WebSockets,
  `Bun.file()` for static files, native streams for streaming.
- No Node `http` compatibility layer, no custom request/response wrappers.

The smallest possible interface between Bun and the application:

```ts
interface HttpServer {
  fetch(request: Request, server: BunServer): Response | Promise<Response>;
  websocket?: BunWebSocketHandler;
}
```

Everything else is built above that.

## 3. Layer structure

```
Bun.serve
  └─ HttpKernel            owns limits, lifecycle, error boundary, upgrade
      └─ Router            compiled match: route + params (or 404/405)
          └─ RouteExecution  compiled chain: parse → validate → auth → middleware
              └─ Handler      user code
                  └─ ResponseShaper  contract transform + output validation + headers
```

Each layer is a function compiled once. There is no runtime class graph per
request.

## 4. Request lifecycle (explicit phases)

| #   | Phase      | Owner  | Work                                                    | Allocation                              |
| --- | ---------- | ------ | ------------------------------------------------------- | --------------------------------------- |
| 0   | Match      | Router | static map or radix walk; params only on dynamic routes | 0 for static; params object for dynamic |
| 1   | Context    | Kernel | create ctx with request/url/route; lazy fields          | 1 object                                |
| 2   | Parse      | Kernel | body only if route declares it: JSON/text/form/file     | 0 if unused                             |
| 3   | Validate   | Kernel | Standard Schema sections in fixed order                 | schema-owned                            |
| 4   | Authorize  | Units  | contract `authorize` + ability checks                   | 0                                       |
| 5   | Middleware | Kernel | precompiled pre-pass array                              | 0 extra closures                        |
| 6   | Handler    | User   | business logic                                          | user-owned                              |
| 7   | Shape      | Kernel | contract transform, output validation, status           | 0 or 1 Response                         |
| 8   | After      | Kernel | after-hooks (may observe, not replace)                  | 0                                       |
| 9   | Error      | Kernel | normalize any throw to the error contract               | 1 Response on error                     |

The phase order is a public contract and is documented, inspectable via
`kwiva route:list`, and tested.

Design rules:

- **Parse only what the route declares.** A GET with no body schema never
  touches the body.
- **Validate once.** Sections are split at registration; the compiled route
  holds the per-section schema list.
- **Authorize before middleware?** No: middleware may establish identity
  (session, tenant), so the order is middleware → authorize. But middleware
  that is pure (CORS, rate limit) runs before identity; this is expressed by
  ordering within the same pre-pass, not by a second pipeline.
- **Post-processing is a named phase**, not code after `next()`.

## 5. Request context

The context is a plain object with request-derived data and typed helpers.
It is not a service locator.

```ts
interface BaseContext {
  readonly request: Request;
  readonly url: URL;
  readonly params: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string | string[]>>;
  readonly headers: Headers;
  readonly cookies: Readonly<Record<string, string>>;
  readonly ip: string;
  readonly route: RouteInfo; // id, name, method, path
  store: Record<string, unknown>; // per-request typed extension slot
  response: ResponseHelpers; // json/text/html/redirect/noContent/stream
  waitUntil(promise: Promise<unknown>): void;
}
```

Extensions are declared once and composed into the type:

```ts
// A unit declares what it adds.
interface AuthExtension {
  session: Session | null;
  user: User | null;
  can(ability: string, resource?: unknown): boolean;
}
type AppContext = BaseContext & AuthExtension; // composed at defineApp
```

Rules:

- Extensions are additive and typed; no `any` index signature on the context.
- Fields are lazy where they are expensive: `cookies` parses on first access,
  body on first access, `session` only if auth middleware ran.
- Context creation allocates one object; helpers are prototype/shared
  functions bound to the object, not 17 closures per request.
- The app kernel is reachable as `ctx.app` only when the application layer is
  installed; a lightweight app does not carry it.

## 6. Input and validation

- Standard Schema (`~standard`) is the only validation contract. Valibot is the
  default engine, sealed in `@kwivajs/http`; Zod/ArkType work without an adapter.
- The route declares sections: `body`, `query`, `params`, `headers`, `cookie`.
- At registration, sections are split and stored on the compiled route.
- At request time, each declared section validates in a fixed order; the first
  failure throws `ValidationError` with `fields` keyed by dotted path.
- Output schemas are optional and validate the shaped response in development;
  in production they are skipped or sampled (budget decision, see
  `06-performance/`).
- JSON parsing is single-pass and size-limited (`maxRequestBodySize` at Bun).

## 7. Response shaping

Handlers may return:

1. a native `Response` (passed through, headers merged),
2. a plain value (JSON-encoded by default, or the contract's content type),
3. an async iterable (SSE or stream, explicit helper).

Contract routes add `transform` and `status`. Staged headers are merged once
at the end. `set-cookie` and `vary` accumulate; other headers replace.

Serialization uses `JSON.stringify` for JSON; a compiled fast serializer is a
later optimization only if measured.

## 8. Error contract

One shape:

```ts
interface ErrorBody {
  error: {
    code: string; // stable, e.g. "NOT_FOUND", "VALIDATION"
    message: string;
    requestId?: string;
    fields?: Record<string, string[]>;
  };
}
```

- `KwivaError` is the framework error; `normalizeError` accepts unknown throws,
  `Error`, nested records, and database errors.
- Status mapping is one table; custom mappings can override per code.
- In development, `cause` and stack are included; in production they are logged
  and omitted.
- A thrown `Response` is an intentional result and passes through.
- `onError` is a single global boundary; route-level error middleware is a
  named phase before it if the application layer is installed.

## 9. Streaming and SSE

- Native `ReadableStream` is the stream.
- `ctx.stream(setup)` produces SSE with id frames, heartbeat, cleanup on
  cancel, and `Last-Event-ID` exposure.
- Async iterables are converted to SSE only when the route declares it; a
  plain async iterable is not silently turned into SSE.
- Backpressure is delegated to the web stream; the engine never buffers
  unbounded data.

## 10. WebSocket

WebSockets reuse the same route definition and the same validation/auth phases
for the handshake. After upgrade, a per-connection state machine drives user
async generators. Channels/presence are optional layers over an in-process hub.

Rules: one handshake pipeline (no separate WS pipeline with missing auth);
message schemas are validated per message; the inbox is bounded with
backpressure policy.

## 11. Static files and assets

`Bun.file(path)` served directly with ETag/Last-Modified and `Range` handling
delegated to Bun where possible. A static route map is compiled from the asset
manifest; no filesystem check per request in production.

## 12. Time model

| Time             | Work                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------ |
| Import           | Definition modules evaluate; no IO, no server.                                       |
| Definition       | `defineController`/`defineMiddleware` build plain data.                              |
| Application init | Units discovered; routes bound; middleware resolved; schemas split; chains compiled. |
| Server startup   | `Bun.serve` called; route table frozen.                                              |
| Request          | Match, parse declared input, validate, run pre-pass, handler, shape, after.          |
| Shutdown         | Stop accepting, drain in-flight, drain `waitUntil`, close WS, dispose.               |

## 13. Performance budget (targets, to be validated)

Measured on the local harness, relative to bare `Bun.serve` on the same
machine:

| Scenario                  | Budget  |
| ------------------------- | ------- |
| Static GET, text          | ≤ 1.15× |
| Static GET, JSON          | ≤ 1.2×  |
| Dynamic param route       | ≤ 1.3×  |
| 3 no-op middleware        | ≤ 1.35× |
| Validated query           | ≤ 1.5×  |
| Full controller + service | ≤ 1.6×  |

These are engineering budgets, not marketing claims; `06-performance/` records
what was actually measured.

## 14. Open questions

- **Q-H1.** Does Kwiva own `Bun.serve` directly, or keep Elysia as the server
  engine but stop layering a second pipeline? (The greenfield design owns it;
  the migration analysis considers both.)
- **Q-H2.** Output validation in production: off, sampled, or on?
- **Q-H3.** Is the context a plain object with shared functions, or a class
  instance with accessors? (First is simpler and faster; class helps IDE.)
- **Q-H4.** SSE vs raw stream default for async iterables.
