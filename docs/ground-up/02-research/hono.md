# Hono 5.0.0 (verified by local install, 2026-12-10)

> Part of the independent ground-up analysis. h3 and Elysia are covered separately.

## What Hono is

A small, multi-runtime web framework built on the Fetch API: `app.fetch(request)` is
the whole product. It is the clearest reference for a minimal HTTP execution model in
TypeScript.

## Architecture

### 1. Request execution

`app.fetch(request, env, executionCtx)` creates a fresh `Context`, finds the matched
route(s), and executes a composed handler chain. The context wraps the request with:

- `req` (input, parsed body caching, params, query helpers),
- `res` (response factory) and `c.json/text/html/redirect/body/notFound`,
- `set/get` for request-scoped variables,
- `env` and `executionCtx` (runtime bindings, `waitUntil`).

There is no global mutable state per request; the context is the request.

### 2. Routing

Hono's headline engineering is its router family:

- **RegExpRouter** (default for speed): at registration time it builds large regular
  expressions grouped by HTTP method and by static/dynamic shape, so matching a
  request is a handful of regex executions rather than a per-route loop.
- **SmartRouter**: picks between RegExpRouter and TrieRouter based on what patterns
  were registered (e.g. fallback when regex limits are hit).
- **LinearRouter**: no precomputation, useful for serverless cold starts.
- **TrieRouter**: classic trie, portable.

This is a **registration-time vs request-time trade-off made explicit as a policy**.
Kwiva should learn from this: the router should compile at startup, and the strategy
can depend on the route table.

### 3. Middleware composition

`app.use()` pushes handlers; `compose()` turns an array of handlers into one function
that passes an index and `next`. Handlers may be async. A `Response` return
short-circuits. This is the Koa onion model without Koa's generator legacy.

### 4. Sub-apps and mounting

`app.route("/api", subApp)` merges routes under a prefix. Sub-apps are just route
tables; there is no container or module system. Types accumulate on the app generics
so `app.fetch` keeps the merged schema.

### 5. Validation

`@hono/zod-validator`, `@hono/valibot-validator`, etc. wrap a schema and a handler:
the validator reads `req.body/query/params`, parses, and either returns an error
response or calls the handler with typed data. Hono itself does not own validation.

### 6. Type inference

Types are carried in the app's generic parameter (`Schema`), each `.get()` returns a
new app type with the route added. This gives end-to-end inference without decorators
or codegen, but the generic can grow large for big apps.

## What Hono teaches

1. **The web-standard Request/Response is a sufficient server contract.** No custom
   HTTP abstraction is needed on Bun.
2. **Routing is where the performance is.** Compile route tables into matchers at
   registration time.
3. **Middleware is a composed array**, not a class hierarchy.
4. **A context can be small and still cover the common needs** (params, query, body,
   variables, response helpers, runtime bindings).
5. **Runtime portability can be a design constraint without becoming an abstraction
   tax** if the core is Fetch-native.

## Trade-offs to note

- No application architecture: no container, modules, ORM, lifecycle, or CLI. That is
  the space Kwiva fills.
- Type-level route accumulation is elegant but can stress the compiler in very large
  apps.
- Router choice is clever but multiple routers mean multiple matching semantics to
  document and test.

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                                  | Why                          |
| -------- | --------------------------------------------------------------------- | ---------------------------- |
| Adopt    | Fetch-native request/response core                                    | Bun-native, zero abstraction |
| Adopt    | Registration-time route compilation                                   | Performance where it matters |
| Adopt    | Array middleware composition with `next`                              | Simple and debuggable        |
| Adapt    | Router strategy selection → one compiled router with static fast path | Predictable semantics        |
| Adapt    | Context `set/get` → typed store/extensions                            | Keep small, add inference    |
| Reject   | No application layer                                                  | Kwiva is batteries-included  |

## Sources & verification

- Version 5.0.0: verified by installing `hono` in the isolated benchmark workspace.
- Architecture: Hono's documented router/composition design; not re-read from source in
  this session.
