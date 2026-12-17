# 07 — Feature catalog

The complete list of app-facing constructs. Each entry shows the factory
signature, where the construct registers, and where its documentation lives.
Every construct ships with a matching `kwiva make:<construct>` generator
(ADR-0009).

All factories use **convention-based naming**: the `const` declaration **is**
the construct's identity — no string name argument is passed to the factory.
**Const names must end with the construct type suffix** (except `defineModel`,
which uses the entity name).

## defineApp

Assembles the whole application by discovery (ADR-0013). `defineApp` loads
`src/config/*.ts` itself, scans the default folders, and derives providers
from config sections — no wiring imports:

```ts
// src/bootstrap/app.ts
export const app = defineApp({ name: "kwiva-app" });
```

| Folder                     | Discovered                             |
| -------------------------- | -------------------------------------- |
| `src/app/models`           | models                                 |
| `src/app/services`         | services                               |
| `src/app/http/controllers` | controllers                            |
| `src/app/http/middleware`  | middleware                             |
| `src/app/policies`         | policies                               |
| `src/app/jobs`             | jobs                                   |
| `src/app/events`           | events                                 |
| `src/app/listeners`        | listeners (ADR-0132)                   |
| `src/app/tasks`            | tasks                                  |
| `src/app/workflows`        | workflows (`defineWorkflow`, ADR-0140) |
| `src/app/commands`         | commands                               |
| `src/app/mcp/tools`        | MCP tools (`defineMcpTool`, ADR-0021)  |
| `src/app/health`           | health checks (`defineHealthCheck`)    |
| `src/app/notifications`    | notifications (`defineNotification`)   |
| `src/ui/pages`             | pages                                  |

Explicit arrays (`models: [...]`, `controllers: [...]`, …) are **additive** —
they register units that live outside the app tree (e.g. a controller shipped
by a package). A unit referenced twice registers once; identity is the const
name. `providers` is not an option: a `database` config section registers the
data provider, an `auth` section registers the sessions provider.

Registers into: the app kernel. Docs: `01-executive-summary.md`,
`project-structure.md`, ADR-0013.

## defineModule

Declares an app feature module (`const BlogModule = defineModule({ prefix: "/blog" })`,
ADR-0108): an app-local composition unit under `src/modules/<scope>/`. The
folder is the scope; the const name (ending `Module`) is the identity. No name
argument is passed.

```ts
// src/modules/blog/module.ts
import { defineModule } from "@kwivajs/core";

export const BlogModule = defineModule({ prefix: "/blog" });
```

A module mirrors the global tree (`models`, `services`, `http/controllers`,
`http/middleware`, `policies`, `jobs`, `events`, `listeners`, `tasks`,
`commands`, `workflows`, `mcp/tools`, `ui/pages`, optional `config.ts` and
`database/**`). `prefix` applies to controllers and pages; `state`, `decorate`
and `resolve` merge into the app context after global values. Controller route
ids and service keys are scoped (`blog.PostsController`), while model const
names, policy resources, gate names and event names must remain globally
unique.

Generators: `kwiva make:module <scope>`, and `--module <scope>` on every unit
generator. Registers into: the app kernel. Docs: `project-structure.md`,
ADR-0108.

## defineContract

Declares a route's request and response schemas in one place
(`const X = defineContract(options)`, ADR-0015). Request sections are `body`,
`query`, `params`, `headers`, `cookie`, plus `authorize` and `prepare` hooks;
the response section carries `schema`, `status`, and `transform`. Mount a
contract with `defineRoute({ contract: C, handler })` — the handler context is
typed from the contract, and the schemas drive both runtime validation and the
OpenAPI document. Contracts are plain modules under
`src/app/http/contracts/` imported by controllers (not factory-discovered).

Derive variants with `partial`, `pick`, `omit`, `merge` (aliases `partialOf`,
`pickOf`, `omitOf`, `mergeOf`) over the sectioned Valibot objects or plain
shapes; dot paths address nested keys and opaque Standard Schemas are rejected.

## defineController

Groups routes under one signature: `const X = defineController(options)`
(ADR-0007). The options carry `prefix`, `middleware`, and a `routes(api)`
builder; verb calls accept a handler or a route-options object.
**Const names must end with `Controller` suffix.**

```ts
const PostsController = defineController({
  prefix: "/posts",
  middleware: [requireAuthMiddleware],
  routes: (api) => {
    api.get("/:id", getPost);
    api.post("/", {
      input: createPostInput,
      output: postView,
      handler: createPost,
    });
  },
});
```

WebSocket routes use `api.ws(path, handler)` on the same builder. The handler
is an async generator that yields events to the client and receives messages
through the iterator protocol (`11-server.md#websocket-routes`):

```ts
api.ws("/:roomId", {
  input: v.object({ roomId: v.string() }),
  handler: async function* ({ input, session }) {
    yield { type: "joined", user: session.user.name };
  },
});
```

Route options also carry `bind` (route model binding), `name` (URL
generation), and middleware refs (concrete or a named group). `api.group()`
nests prefixes, name prefixes, middleware, and bindings; `middlewareGroups`
declares the named bundles:

```ts
const PostsController = defineController({
  middleware: ["web"],
  middlewareGroups: { web: [cors(), requireAuthMiddleware] },
  routes: (api) => {
    api.group(
      { prefix: "/admin", name: "admin", bind: { post: Post } },
      (admin) => {
        admin.get("/posts/:post", { name: "show", handler: getPost });
      }
    );
  },
});
```

Docs: `11-server.md#routing`, `11-server.md#websocket-routes`,
`11-server.md#route-model-binding`, `11-server.md#route-groups`, ADR-0007.

## defineMiddleware

Wraps routes or the whole app with a pipeline step.
**Const names must end with `Middleware` suffix.**

```ts
const AuthMiddleware = defineMiddleware(async (ctx, next) => {
  const user = await requireUser(ctx);
  if (!user) return ctx.redirect("/login"); // short-circuit
  return next({
    ...ctx,
    user, // value carried downstream
  });
});
```

Built-ins ship with the package: `cors()`, `csrf()`, and `rateLimit()`;
responses are shaped with `ctx.header`/`setHeaders`/`json`/`text`/`noContent`
and the client address is `ctx.ip`.

Docs: `11-server.md#middleware-and-auth`, `11-server.md#built-in-middleware`.

## Request-safety helpers (@kwivajs/http)

`apiVersioning({ versions, defaultVersion })` resolves path → Accept →
header → default and 400s unknown explicit versions; `apiVersion(ctx)` reads
the result and `versionedGroup(api, "2", setup)` mounts versioned routes.
`signedUrl(path, params, { secret, expires })` + `signed({ secret })` verify
HMAC-SHA256 query/header signatures. `idempotency()` replays keyed responses
(409 in flight, 422 on fingerprint mismatch). `webhook()`/`verifyWebhook()`
sign and verify webhooks; `rawBody()` exposes the wire bytes. `maintenance()`
returns 503 + `Retry-After` with health/Panel/IP/signed bypasses; the CLI
toggles it with `kwiva down`/`up`/`maintenance:status`. ADR-0145.

## defineHealthCheck

A dependency probe for the liveness/readiness endpoints, discovered from
`src/app/health/`. **Const names must end with the `Check` suffix.**

```ts
import { databaseCheck, defineHealthCheck } from "@kwivajs/http";

export const DatabaseCheck = defineHealthCheck(databaseCheck());
```

`defineHealthCheck(check)` accepts `(ctx?) => boolean | { ok, detail? }` (or a
promise). Built-ins are `databaseCheck()` and `cacheCheck()`. Checks run
concurrently with a per-check timeout and never reject the batch: a thrown
error or timeout is reported as `{ ok: false, detail }`.

Routes are mounted by the boot seam only when the app has discovered checks or
a `health` config section: `GET /health` and `/health/live` (liveness, no
dependency calls) and `GET /health/ready` (runs the checks, 200/503). The
`health` section configures `path`, `livePath`, `readyPath`, `timeoutMs` and
`errorStatus` (`validateHealthConfig`). `createHealthController(checks, config)`
builds the controller for custom mounting.

Docs: `11-server.md#health-checks`.

## defineRoute

A typed endpoint inside a controller: `input`, `output`, `middleware`, handler.
Usually defined inline via the `api.get/post/...` builder.

Docs: `11-server.md#api-design`.

## defineService

Business logic, route-agnostic and testable.
**Const names must end with `Service` suffix.**

```ts
const PostsService = defineService(({ context }) => ({
  async list(query) {
    return Post.where((f) => f.published, true).get();
  },
  async create(input) {
    return Post.create(input);
  },
  async get(id) {
    return Post.findOrFail(id);
  },
  async update(id, input) {
    return Post.findOrFail(id).then((p) => p.update(input));
  },
  async remove(id) {
    return Post.findOrFail(id).then((p) => p.delete());
  },
}));
```

Docs: ADR-0008, `11-server.md#api-design`, `project-structure.md`.

## defineModel

A persisted entity with typed fields, relations, and a fluent query builder.
The const name **is** the model identity; no string name argument is needed.
Uses the entity name (no suffix). The model provides a typed query builder
directly on the const (no `.repository`), AND automatically exposes REST
endpoints at `/api/{pluralized-model-name}`:

| Method   | Path             | Operation | Description                    |
| -------- | ---------------- | --------- | ------------------------------ |
| `GET`    | `/api/posts`     | List      | Query with filters, pagination |
| `GET`    | `/api/posts/:id` | Get       | Fetch single resource          |
| `POST`   | `/api/posts`     | Create    | Create new resource            |
| `PATCH`  | `/api/posts/:id` | Update    | Partial update                 |
| `DELETE` | `/api/posts/:id` | Delete    | Remove resource                |

Field references come in two forms (ADR-0013 D5). Typed callbacks
(`f => f.field`) reference camelCase field names; raw **snake_case column
strings** pass straight through, typed by Kysely's schema:

```ts
const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string().unique(),
  body: f.text().optional(),
  publishedAt: f.dateTime().optional(),
  views: f.integer().default(0),
  author: f.belongsTo("user").optional(),
  comments: f.hasMany("comment"),
  tags: f.manyToMany("tag"),
  orders: f.hasManyThrough("order", "customer"),
  notable: f.morphTo(),
}));

// Fluent, typed query builder
const recent = await Post.where((f) => f.publishedAt, ">", weekAgo)
  .orderBy((f) => f.createdAt, "desc")
  .limit(10)
  .get();

// Column strings (snake_case, typed by Kysely)
const alsoRecent = await Post.where("published_at", ">", weekAgo)
  .orderBy("created_at", "desc")
  .limit(10)
  .get();

// Find by ID
const post = await Post.find(id);

// Create
const post = await Post.create({ title: "Hello" });

// Aggregates
const count = await Post.where((f) => f.publishedAt, "!=", null).count();

// Select specific fields
const titles = await Post.select(
  (f) => f.title,
  (f) => f.views
).get();

// Auto-exposed REST endpoints (no manual controller needed)
// GET    /api/posts
// GET    /api/posts/:id
// POST   /api/posts
// PATCH  /api/posts/:id
// DELETE /api/posts/:id
```

Model options also accept a declarative `search` block (ADR-0020, ADR-0022):

```ts
const Post = defineModel(
  (f) => ({ id: f.id(), title: f.string(), body: f.text().optional() }),
  {
    search: {
      fields: [
        { field: "title", weight: "A" },
        { field: "body", weight: "B" },
      ],
      language: "english", // default; a Postgres regconfig literal
    },
  }
);
```

`ModelSearchOptions` (`@kwivajs/core`) is
`{ fields: ModelSearchField[]; language?: string }` with weights
`"A" | "B" | "C" | "D"`; it is additive to the frozen model IR (`IR_VERSION`
stays 1). See `#full-text-search`.

Model options also accept a `rest` block (ADR-0072) that narrows the auto-REST
query surface; absent means every declared queryable field and relation:

```ts
const Post = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    status: f.enum("draft", "published"),
  }),
  {
    rest: {
      allowedFilters: ["status", "author.name"], // dotted path for relation filters
      allowedSorts: ["title"],
      allowedIncludes: ["author"],
      allowedFields: ["id", "title", "status"],
      maxPerPage: 50,
    },
  }
);
```

Unknown or disallowed input is a `VALIDATION` error (HTTP 422) with per-field
issues; hidden, non-visible, vector and policy-denied fields are never
filterable, sortable or selectable.

Model options also accept `casts` (json/array/date/scalars), `accessors`,
`mutators`, and `globalScopes`; `.observe({...})` registers hook bundles:

```ts
const Post = defineModel(
  (f) => ({ id: f.id(), meta: f.text(), tenantId: f.uuid() }),
  {
    casts: { meta: "json" },
    accessors: { excerpt: (row) => String(row.title ?? "").slice(0, 80) },
    globalScopes: [(q) => q.where((f) => f.tenantId, currentTenant())],
  }
).observe({ afterCreate: async (_ctx, row) => audit("post.created", row.id) });
```

Docs: `10-database.md#models`, `10-database.md#query-builder`,
`10-database.md#casts-accessors-mutators`,
`10-database.md#observers-and-global-scopes`,
`10-database.md#full-text-search`.

## Full-text search

Declared once on the model, materialized by the migration, queried on the
model builder (ADR-0020, ADR-0022). The migration DSL op `db.searchable(...)`
creates a **stored generated** `search_vector tsvector` column plus a GIN
index; `kwiva make:migration` / `migrate:generate` emits it from the model's
`search` option:

```ts
defineMigration("add_posts_search", (db) => {
  db.searchable(
    "posts",
    [
      { field: "title", weight: "A" },
      { field: "body", weight: "B" },
    ],
    { language: "english" }
  );
});
```

`Post.search(term, options?)` returns a search-mode builder with
`WHERE search_vector @@ websearch_to_tsquery(language, term)`:

```ts
const hits = await Post.search("graphql", {
  language: "english", // optional, defaults to the model language
  orderBy: "rank", // rank (default) or another orderable field
  includeRank: true, // adds searchRank: number
  includeSnippet: true, // adds headline: string
}).get();
// hits[0].searchRank, hits[0].headline
```

Ranking uses `ts_rank()` and snippets use `ts_headline()`; an explicit
`.orderBy(...)` wins over rank order. Tenant and soft-delete scopes apply
exactly as in normal queries, and `.get()`/`.first()`/`.count()`/`.paginate()`
work unchanged. Searching a model without a `search` declaration throws a
developer-facing `KwivaError` with code `SEARCH_NOT_CONFIGURED` (HTTP 500).

`@kwivajs/data` adds `validateSearchConfig` (validates `SearchConfig` —
`{ engine: "postgres", language?: string }`), `searchAcross(models, term,
limit?)`, and the `SearchConfig`/`SearchHit` types. `searchAcross` merges hits
by normalized rank and never imports Kysely; `@kwivajs/data` exports
`reindexSearch` for rebuilds. `kwiva search:reindex [model]` reindexes a
searchable model's GIN index (all models when omitted).

Docs: `10-database.md#full-text-search`, `06-package-map.md#kwivasearch`.

## Vector search

Optional pgvector storage and retrieval on `@kwivajs/data` (ADR-0144):

| Surface                                           | Meaning                                                       |
| ------------------------------------------------- | ------------------------------------------------------------- |
| `f.vector({ dimensions })`                        | vector model field (`kind: "vector"`, hydrated as `number[]`) |
| `db.extension("vector")`                          | migration guard (alias of `createExtension`)                  |
| `db.vectorIndex(table, column, { type, metric })` | HNSW/IVFFlat index sugar                                      |
| `.nearest(field, embedding, { limit, metric })`   | distance ordering                                             |
| `.selectDistance(field, embedding, { as })`       | distance projection                                           |
| `.search(term).nearest(field, embedding)`         | hybrid FTS + vector ranking (RRF)                             |

Metrics are `cosine` (default), `l2` and `ip`. PGLite does not bundle the
`vector` contrib: vector migrations fail with `CAPABILITY` there, and
`kwiva doctor` reports a missing extension. Vector fields are never REST
filters, sorts, selects or response fields.

Docs: `10-database.md#vector-search-pgvector`.

## defineMigration

A named schema change, generated from model definitions and drift-checked.

```ts
defineMigration("2026_09_19_0000_create_posts_table", (db) => {
  db.createTable("posts", (t) => {
    t.id().primary();
    t.addColumn("title", (c) => c.string().unique());
  });
  db.addComment("posts", "Blog posts.");
});
```

Docs: `10-database.md#migrations-and-seeding`.

## defineSeeder

Deterministic data used by `kwiva seed` (dev/test/CI).

Docs: `10-database.md#migrations-and-seeding`.

## definePolicy

An authorization rule attached to a resource.
**Const names must end with `Policy` suffix.**

```ts
const PostPolicy = definePolicy(
  {
    manage: (user, post) => user.id === post.authorId,
    view: () => true,
  },
  { before: (user) => (user?.role === "admin" ? true : null) }
);
```

Abilities are named `{resource}.{action}` where action is
`read | create | update | delete` or a custom controller action (`publish`,
`archive`, …). Absent users reach the rule (guest-aware rules decide);
`before` short-circuits (`true`/`false` win, `null` falls through) and is a
reserved key. Checked via `ctx.can('posts.update', post)`,
`can('posts.update', post)` (ambient), `can(PostPolicy, user, 'update',
post)` (explicit), or enforced with `await authorize('posts.update', post)`
(throws `ForbiddenError`). `whereCan` filters rows per-row.

Built-ins ship with the package: `cors()`, `csrf()`, and `rateLimit()`;
responses are shaped with `ctx.header`/`setHeaders`/`json`/`text`/`noContent`
and the client address is `ctx.ip`.

Docs: `11-server.md#middleware-and-auth`, `11-server.md#built-in-middleware`.

## defineGate

A one-off composable ability check that doesn't need a full policy file.
**Const names must end with `Gate` suffix.**

```ts
const onlyEditors = defineGate((user) => user.role === "editor");
```

Used on routes and pages with `gate: onlyEditors`. Gates compose with policies
and never depend on request context (`11-server.md#gates`). Check with
`checkGate(gate, user, resource?)`, enforce with `authorizeGate(gate, user,
resource?)`. Gates receive the possibly-absent user (guest gates allowed);
assuming checks fail closed.

Docs: `11-server.md#gates`, `11-server.md#middleware-and-auth`.

## Identity flows (Better Auth)

`@kwivajs/auth` wraps Better Auth as its sole engine. The BA handler is mounted
at `basePath` (default `/api/auth`) by `createAuthRuntime(...).install(app,
server)`; sign-up, sign-in, sign-out, password reset, magic links, email
verification, 2FA, OAuth, API tokens and admin/organization management are
served there. Kwiva resolves the resulting session into `ctx.session` /
`ctx.user`:

```ts
const runtime = createAuthRuntime({ config: authSection, policies });
runtime.install(appCtx, server);
// middleware
const RequireAuth = requireAuth();
const GuestOnly = guestOnly({ redirectTo: "/login" });
```

`requireAuth()` attaches the session, user, `ctx.can` and the ambient
`AuthScope`; `guestOnly()` is its inverse (anonymous proceeds, authenticated
requests redirect or 409). Authorization keeps the Kwiva API
(`definePolicy`, `defineGate`, `can`, `authorize`, `whereCan`) and composes
over BA admin/organization ACL: an explicit row-aware policy answers first,
then the BA permission view, then deny.

Docs: `docs/auth.md`, `11-server.md#requireauth-guestonly-and-usesession`.

## definePage and layouts

Renderable UI units with server rendering and soft navigation. Discovered
pages derive their route from the file path (`definePage({ load, render })`,
ADR-0014); additive/out-of-tree pages keep the explicit form
(`definePage(path, { load, render })`), where the explicit path wins. Pages
never name a layout. Layouts are plain components in `src/ui/layouts/`:
`root.tsx` wraps every page, a path-mirrored file scopes its subtree, and the
deepest match wraps first with ancestors composing outward (ADR-0013).
`load` prefetches (server first, client on soft visits); `head` fills the
document head; `middleware` runs before `load`; `redirect()`/`notFound()`
map to 302/404. Navigation: `Link`, `useRouter` (`visit`/`reload`/`back` +
progress events), `usePage` (ADR-0017); `hydrateApp` owns the browser tree.

Docs: `12-ui.md#pages-and-server-rendering`, `12-ui.md#file-based-routing`,
`12-ui.md#layouts`, `12-ui.md#navigation`, ADR-0014, ADR-0017.

## The client (configuration, not a factory)

The typed client and data hooks ship from `@kwivajs/client` as a **singleton**
built from the `client` section of `src/config/` (ADR-0013; engines Eden +
TanStack Query, ADR-0012, ADR-0016). There is no `defineClient` — configure and import:

```ts
// src/config/client.ts
export default defineConfig({ baseUrl: "http://localhost:3000", headers });

// app code
import {
  client,
  useList,
  useResource,
  useMutation,
  useInfiniteList,
  useForm,
  invalidate,
} from "@kwivajs/client";
await client.PostsController.get({ params: { id } }); // typed input/output
const posts = useList("PostsController.list", { query: { page: 1 } });
const form = useForm({ title: "" });
await form.post("PostsController.create"); // 422 → form.errors
```

`kwiva new` generates `src/ui/layouts/root.tsx` with `ClientProvider`, and
buffered SSR renders embed the dehydrated query cache automatically (one
isolated query client per document, restored on hydration;
`09-client.md#server-rendering`).

Docs: `09-client.md#rpc-client`, `09-client.md#data-hooks`.

## defineJob, defineEvent, defineTask, defineMail

Background, broadcast, scheduled, and mail units of work.

### defineEvent

Domain events with broadcast channels and typed payloads.
**Const names must end with `Event` suffix.**

```ts
type MessagePosted = { roomId: string; messageId: string };

const MessagePostedEvent = defineEvent<MessagePosted>({
  broadcast: (e) => `chat.${e.roomId}`,
  listeners: ["send-webhook", "update-stats"],
  queued: true,
});

await MessagePostedEvent.emit({ roomId: "room-1", messageId: "msg-1" });
MessagePostedEvent.on("send-webhook", (e) => {
  /* ... */
});
MessagePostedEvent.channelFor({ roomId: "room-1", messageId: "msg-1" });
// → "chat.room-1"
```

The const reference is the identity. Payloads are generic records
(`defineEvent<T extends Record<string, unknown>>`); an optional Standard Schema
`schema` validates payloads before fan-out (`ValidationError` with `fields`).
`emit` delivers in-process to every subscriber; `emitUntil` resolves the first
non-`undefined` response in registration order (aborting on error);
`emitIf`/`emitUnless` gate on a boolean; `emitMany` emits an array in order.
`on(listener, handler, { priority, once })` orders delivery (highest priority
first) and supports one-shot handlers; `hasListeners()`, `listenersOf()` and
`forget()` introspect and clear subscriptions. Optional `name` supplies the bus
catalog name, `middleware` adds per-event interception, and `afterCommit` holds
delivery until the injected transaction hook fires.

`EventsConfig` (`@kwivajs/events`) is the `src/config/events.ts` section type
(`driver`, `prefix`, `discover`, `bus.middleware`). The framework installs one
internal bus from it at boot; see ADR-0132.

Docs: `06-package-map.md#kwivaevents`.

### defineListener

Named listener units discovered from `src/app/listeners/` and mounted at boot.
**Const names must end with `Listener` suffix.**

```ts
const SendWebhookListener = defineListener({
  on: MessagePostedEvent, // event, catalog name, or `*` pattern
  shouldHandle: (e) => e.roomId !== "muted",
  handle: async (e, ctx) => {
    ctx.logger.info("sending", { name: ctx.name, service: ctx.ctx.services });
  },
  failed: (e, error) => {
    /* ... */
  },
  priority: 10,
  once: false,
  queue: { tries: 3, backoff: "exponential" },
});
```

Defining a listener is inert; `defineApp` discovery calls `attach(bus, { ctx,
name })` after the app context is ready. `handle` receives the payload first
(existing one-argument handlers keep working) plus a `ListenerContext` carrying
the const name, `AppContext`, logger, bus, and attempt. `on` accepts several
events/patterns; `failed` observes handle failures (which still surface from
`emit`); `queue` dispatches through the injected queue driver, falling back to
in-process `afterResponse` retries. `unsubscribe()` detaches.

### Event broadcasting

Declarative broadcasting on `defineEvent`, mapped onto `@kwivajs/http`
channels by `broadcastEvent` (the events package stays transport-agnostic):

```ts
const MessagePostedEvent = defineEvent<MessagePosted>({
  broadcastOn: [{ private: "chat.room-1" }, "chat.global"],
  broadcastAs: "MessagePosted",
  broadcastWith: (e) => ({ messageId: e.messageId }),
  broadcastWhen: (e) => e.roomId !== "muted",
});

await emitAndBroadcast(MessagePostedEvent, {
  roomId: "room-1",
  messageId: "m",
});
```

`broadcastOn` takes public names or private/presence markers; `channelFor`
still works as the fallback. Private/presence markers declare the topic —
attach subscription policies via `channel(name).policy(...)`.

### Event fakes

```ts
import { fakeEvents, assertEmitted, restoreEvents } from "@kwivajs/events";

fakeEvents(MessagePostedEvent);
await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
assertEmitted(MessagePostedEvent, (e) => e.roomId === "r");
restoreEvents();
```

Emissions are recorded instead of delivered while faked; `assertNotEmitted`,
`assertEmittedTimes`, `assertListening`, `assertNothingEmitted`, `resetEvents`
and scoped `fakeFor(callback, ...events)` complete the set. `fakeEvents()` with
no events records every bus emission, including those made through helpers.

### Event helpers

Explicit imports from `@kwivajs/events` (ADR-0023, ADR-0132):

```ts
import {
  emit,
  emitIf,
  emitUnless,
  emitUntil,
  listen,
  defer,
  eventBus,
} from "@kwivajs/events";

await emit(MessagePostedEvent, { roomId: "r", messageId: "m" });
await emitIf(condition, MessagePostedEvent, data);
const off = listen(MessagePostedEvent, (data) => {
  /* ... */
});
await defer(async () => {
  await emit(MessagePostedEvent, data);
});
```

`listenPattern(pattern, handler)` subscribes to wildcard catalog names;
`eventList()` snapshots the catalog. HTTP broadcasting stays explicit in
`@kwivajs/http` (`broadcastEvent`, `emitAndBroadcast`).

### defineJob

**Const names must end with `Job` suffix.**

```ts
const SendEmailJob = defineJob({
  input: sendEmailInput, // Standard Schema contract, validated on dispatch
  queue: "mail", // default 'default'
  tries: 3, // total attempts (default 1)
  backoff: "exponential", // 'fixed' | 'exponential' (default 'exponential')
  backoffMs: 1000, // base delay (`baseMs` alias); maxBackoffMs caps it
  jitter: true, // randomize delays (default true)
  timeoutMs: 5000, // per-attempt timeout (race; handler is abandoned)
  middleware: [throttle("mail", { max: 10, windowMs: 60_000 })], // (ctx, next) => … outermost-first
  unique: { key: (input) => input.to, ttlMs: 3_600_000 }, // at most one pending per key
  afterCommit: true, // enqueue on transaction commit (per-dispatch wins)
  priority: 10, // drain priority (call → job → connection → 0)
  onSuccess: async ({ result }) => {},
  onFailure: async ({ error, attempts }) => {},
  handler: async (input) => {
    /* ... */
  },
});
```

The const reference is the identity — no string name argument, no
serialization keys (the memory engine holds refs). Dispatch and
orchestration from `@kwivajs/jobs`:

```ts
await dispatch(SendEmailJob, { to: "ada@example.com" }); // enqueue → id
await dispatch(SendEmailJob, input, { queue: "urgent", delayMs: 60_000 });
await dispatchSync(SendEmailJob, input); // one inline attempt (tests/flows)
await dispatchChain(
  [
    { job: ResizeJob, input: { id } },
    { job: NotifyJob, input: { id } },
  ],
  { catch: async (error, entry, index) => {} } // short-circuits, no throw
);
const batch = await dispatchBatch({
  jobs: [{ job: ResizeJob, input }],
  then: async (results) => {},
  catch: async (errors) => {},
  finally: async () => {},
  allowFailures: true,
});
batch.handle.cancel(); // unstarted members skip; in-retry aborts via skipIfBatchCancelled
batch.handle.progress(); // { total, pending, completed, failed, skipped, cancelled }
await retryFailed(failedId); // re-enqueue a failed record (Laravel queue:retry)
await retryAllFailed(); // re-enqueue every retryable failure
startWorker({ queues: ["default"], concurrency: 4 }); // → { stop(), stopWhenEmpty() } (drains)
failedJobs(); // terminally failed records
pruneFailed(7 * 24 * 3600_000); // age out old failures
queueMetrics(); // pending (+by queue), failed, processed, workers
onJobEvent("failed", ({ job, error }) => {}); // processing | retrying | processed | failed
fakeQueue(); // Bus::fake equivalent: assertDispatched / assertNotDispatched /
// assertNothingDispatched / assertDispatchedCount + restore()
```

Built-in middleware: `throttle(key, …)` (over-limit attempts release and
rerun without consuming a try), `withoutOverlap(key, …)` (the job-level
counterpart of the scheduler's `withoutOverlapping(task)`), and
`skipIfBatchCancelled()` (throws `BatchCancelledError`, which propagates
through retries untouched so batches mark the member skipped).

`dispatchAfterResponse` is deferred to M8 (needs the HTTP lifecycle hook).
Crash-recovery redelivery (visibility timeouts) is deferred to a durable
driver. No `engine.release` — in-process retry subsumes it; durable drivers
add lease ops later.

### defineTask

**Const names must end with `Task` suffix.**

```ts
const CleanupTask = defineTask({
  schedule: "0 2 * * *", // 5-field cron or @daily/@hourly/… macro (undefined = manual-only)
  description: "Nightly cleanup",
  handler: async ({ now, logger }) => {
    /* ... */
  },
});
await runTask(CleanupTask); // programmatic/CLI invocation
withoutOverlapping(CleanupTask); // skip a tick while the previous run is in flight
startScheduler({
  tasks: [CleanupTask],
  tickMs: 60_000,
  timeZone: "America/New_York",
}); // → { tick, stop }
nextRun("0 2 * * *", new Date()); // pure cron helpers (optional IANA zone)
isDue("0 2 * * *", new Date());
```

The const reference is the identity — no string name argument. Ticks wrap
each due task as an ad-hoc job and dispatch it through the 6.1 queue (the
worker executes it); `startScheduler({ timeZone })` (wired from
`JobsConfig.scheduler.timezone` at boot) evaluates cron in that IANA zone's
wall clock, unset means local time. `kwiva task`
CLI wiring is deferred to M8.

### defineMail

**Const names must end with `Mail` suffix.**

```ts
const WelcomeMail = defineMail({
  to: (user: { email: string }) => user.email,
  subject: "Welcome to Kwiva",
  render: (data: { name: string }) => `Hello ${data.name}!`,
});

await WelcomeMail.to(user).send({ name: "Ada" });
```

The const reference is the identity — no string name argument. `subject`
accepts a string or a data-derived function; `render` returns the text body
(helpers: `renderString`, `escapeHtml` from `@kwivajs/mail`). `html`/`text`
alternatives and `markdown` sources (rendered with string components
`mailButton`, `mailPanel`, `mailTable` — no JSX) build the HTML body.
The envelope carries `from` (defaults to `MailConfig.from`), `cc`, `bcc`,
`replyTo` (named addresses supported), plus `tags`, `metadata`, and
`attachments` (`Attachment.fromPath`/`fromData`). Dispatch runs over the
`Transport` seam (`MemoryTransport`, `ConsoleTransport`, plus config-selected
SMTP/Resend adapters):
`Mail.to(user).send(data)` delivers now, `.queue(data)` records background
intent (in-process until M6), `.later(ms, data)` waits first; pass a
transport per call or set the default with `setTransport()`. Empty recipients
throw `ValidationError`; transport failures surface as typed `KwivaError`.
`MailConfig` (`@kwivajs/mail`) is the `src/config/mail.ts` section type; it names
the transport and env vars (`env: { apiKey: "RESEND_API_KEY" }`) but never
holds credentials.

```ts
const ReportMail = defineMail({
  to: (user: { email: string }) => user.email,
  from: { address: "reports@example.com", name: "Reports" },
  subject: (data: { title: string }) => `Report: ${data.title}`,
  render: (data: { title: string }) => `See ${data.title}`,
  markdown: "See **{{ title }}**!",
  attachments: [Attachment.fromPath("/tmp/report.pdf")],
});

await ReportMail.to(user).send({ title: "Q3" });
await ReportMail.to(user).queue({ title: "Q3" });
```

Docs: `06-package-map.md#kwivamail`.

### defineNotification

Multi-channel notifications: one message, several channels. **Const names
must end with the `Notification` suffix.**

```ts
import { defineNotification } from "@kwivajs/notifications";

export const InvoicePaidNotification = defineNotification({
  channels: ["mail", "database", "broadcast", "webhook"],
  mail: (data: { id: string }) => ({
    subject: `Invoice ${data.id} paid`,
    render: (d: { id: string }) => `Invoice ${d.id} was paid.`,
  }),
  database: (data: { id: string }) => ({ invoiceId: data.id }),
  broadcast: (data: { id: string }) => ({
    channel: `invoices.${data.id}`,
    event: "InvoicePaid",
    payload: data,
  }),
  webhook: (data: { id: string }) => ({
    url: "https://example.com/hooks/invoices",
    payload: data,
  }),
});

await notify(user, InvoicePaidNotification, { id: "inv_1" });
```

Channels are `mail` (reuses `defineMail`), `database` (the `notifications`
table through the delivery context or the installed database), `broadcast`
(the HTTP hub plus a named event) and `webhook` (HMAC-SHA256 signed, retried
through the jobs dispatcher when one is wired). The delivery context is
installed at boot; tests use `fakeNotifications()` with `assertSent`,
`assertSentOn` and `assertNothingSent`. `defineNotification` is the application
notification; Panel's `definePanelNotification` is the admin UI descriptor.

Docs: `14-notifications.md`, `06-package-map.md#kwivanotifications`.

### Config-selected provider adapters

Provider packages implement internal builders, not app-facing `defineX`
factories. App code selects them in `src/config/*.ts`; credentials stay in
env vars or the Cloud secret store, and config names only the env keys:

| Section                                   | Driver field | Adapter package                                |
| ----------------------------------------- | ------------ | ---------------------------------------------- |
| `src/config/auth.ts`                      | `driver`     | `@kwivajs/auth` (Better Auth)                  |
| `src/config/mail.ts`                      | `transport`  | `@kwivajs/mail` (SMTP), `@kwivajs/mail-resend` |
| `src/config/cache.ts`, `src/config/kv.ts` | `driver`     | `@kwivajs/store-redis`                         |
| `src/config/jobs.ts`                      | `driver`     | `@kwivajs/jobs-pg-boss`                        |

`checkEnvRefs` rejects literal secrets and accepts only `UPPER_SNAKE` env var
names. A public `defineX` allowlist and adapter deny-list are enforced by
`test/functionality/definex-surface.test.ts`.

## Storage, cache, and KV (plain facades)

These are configured facades, not `defineX` factories — like the client
singleton, they are sections and imports (ADR-0018, ADR-0019).

The storage singleton from `@kwivajs/storage` is configured by
`src/config/storage.ts` (`StorageConfig`: `default`, `disks`, and
`tenant.scoped`/`prefix`, with drivers `local|memory|s3|gcs|azure|
vercel-blob`):

```ts
import { initStorage, storage, assetUrl } from "@kwivajs/storage";

initStorage({
  default: "uploads",
  disks: {
    uploads: { driver: "local", root: "./storage/uploads" },
    avatars: { driver: "s3", options: { bucket: "avatars" } },
  },
  tenant: { scoped: true, prefix: "app" },
});

const result = await storage.disk("uploads").put("invoices/1.pdf", body);
const url = await storage
  .disk("uploads")
  .signedUrl("invoices/1.pdf", { expiresIn: 3600 });
const src = assetUrl("logo.svg"); // hashed build asset
```

`storage.disk(name)` (default disk when omitted) exposes `put`, `get`,
`download`, `head`, `exists`, `delete`, `list`, `listAll`, `search`, `copy`,
`move`, `url`, `signedUrl`, `signedUploadUrl`, and `file(key)`. The facade
also proxies those methods on the default disk, and `getStorage()` /
`resetStorage()` read / reset the singleton. Kwiva owns the value types
`FileMeta`, `StoredFile`, `UploadResult`, `SignedUpload`, and `StorageBody`;
failures throw `StorageError` with codes `STORAGE_NOT_FOUND`,
`STORAGE_CONFLICT`, `STORAGE_INVALID`, `STORAGE_UNAVAILABLE`, and
`STORAGE_TENANT_REQUIRED`. Tenant keys are prefixed
`{prefix}/{tenantId}/...` and fail closed. Tests use `storage.fake()` with
`assertUploaded`, `assertExists`, `assertMissing`, and `assertDeleted`.
`kwiva storage:sync <from> <to> [--prune] [--dry-run]` moves disks and
`kwiva storage:clear [disk] [--force]` empties one.

Cache and KV live in `@kwivajs/core` over sealed Keyv v6. The
`src/config/cache.ts` and `src/config/kv.ts` sections select
`memory|file(sqlite)|redis|postgres`; use `env: { url: "CACHE_URL" }` for
connection details instead of embedding credentials. The process facades are
`getCache()` and `getKv()`:

```ts
import { getCache, getKv } from "@kwivajs/core";
const cache = getCache();
const kv = getKv();

await cache.set("posts:1", post, { ttl: 60_000, tags: ["posts"] });
const post = await cache.wrap("posts:1", () => loadPost(1), {
  ttl: 60_000,
  swr: true,
});
await cache.invalidateTags(["posts"]);
await kv.set("lock:job-1", owner, { ttl: 5_000 });
const flags = kv.namespace("flags"); // scoped KvView: get/set/has/delete
```

`cache.remember` is an alias of `wrap`; concurrent `wrap` callers share one
factory execution (single-flight). Both facades prefix keys with the active
tenant id, and cache tag indexes are tenant-scoped too. `initCache` /
`initKv` configure the singletons; `resetCache` / `resetKv` are test-only.

`cache.lock` is a lease over atomic driver primitives:

```ts
const lock = cache.lock("report:2026", { ttl: 30_000 });
const lease = await lock.acquire(5_000); // wait up to 5s
if (lease) {
  try {
    // ...work that must not overlap another holder
  } finally {
    await lease.release(); // only deletes our own lease
  }
}
```

`acquire(waitMs?)` resolves a handle with a `fencingToken`, `extend(ttl?)`
refreshes it, and `release()` is owner-checked. The memory driver supports it
fully; Keyv-backed drivers throw `KwivaError("CAPABILITY")` because Keyv has no
portable atomic set-if-absent. Tokens are monotonic only when the driver
implements atomic `increment` (`handle.monotonic` reports which guarantee
applies). Lock keys share the cache's tenant prefix under `cache-lock:`.

Docs: `10-database.md#cache-and-kv`, `11-server.md#caching`,
`06-package-map.md#kwivastorage`.

## Image processing and conversions

`@kwivajs/image` (ADR-0143) wraps a sealed sharp engine. `image(source)` accepts
a path, `Uint8Array`/`ArrayBuffer`, or `Blob` (`Bun.file` is a Blob) and is
chainable:

```ts
import { image } from "@kwivajs/image";

const bytes = await image("./photo.jpg")
  .cover(128, 128)
  .format("webp")
  .quality(80)
  .toBuffer();

await image(bytes).contain(640, 480).store("uploads", "avatars/1.png");
```

`metadata()` reads the header; inputs are capped at 20 MiB and 40 MP by
default (`image(source, { limits })`). `defineConversions` declares named
conversions and returns `convert`/`store`; `useConversions` activates a
registry for the standalone `convert`/`storeConversion` helpers:

```ts
import { convert, defineConversions, useConversions } from "@kwivajs/image";

const conversions = defineConversions({
  thumb: { width: 128, height: 128, fit: "cover", format: "webp", quality: 80 },
});

await conversions.convert("./photo.jpg", "thumb");
useConversions(conversions);
await convert("./photo.jpg", "thumb");
```

Docs: `06-package-map.md#kwivaimage--image-processing-and-conversions-adr-0143`,
ADR-0143.

## defineWorkflow

Declares a durable, resumable workflow (ADR-0140). `const X = defineWorkflow(options, handler)` — **const names end with `Workflow`**. The const is the
Kwiva identity; `options.name` is the stable durable identity in the backend;
changing either while runs are in flight orphans those runs.

```ts
import { defineWorkflow } from "@kwivajs/workflows";

export const SendWelcomeEmailWorkflow = defineWorkflow(
  { name: "send-welcome-email" },
  async ({ input, step }) => {
    const user = await step.run({ name: "fetch-user" }, () =>
      User.findOrFail(input.userId)
    );
    await step.sleep("wait-1h", "1h");
    await step.run({ name: "send-email" }, () => sendWelcomeEmail(user));
    return { userId: user.id };
  }
);
```

The handler receives `input`, `step`, `version`, and `run`. `step` is
OpenWorkflow's API unchanged: `run`, `sleep`, `runWorkflow`, `sendSignal`,
`waitForSignal`. Side effects and non-deterministic reads must be inside
`step.run`; step outputs must be JSON-serializable. The returned definition
has `.start()`, `.schedule()`, `.spec`, and `.fn`.

Discovered from `src/app/workflows/`; `kwiva make:workflow <Name>` generates
there. Explicit `app.workflows: [...]` is additive. Runtime is explicit via
`initWorkflows` / `startWorker`; `kwiva workflows:work` wires both from app
config. `src/config/workflows.ts` selects the Postgres backend only.

Registers into: the workflow runtime (client registry + worker). Docs:
`13-workflows.md`, ADR-0140.

## defineCommand

CLI command definitions. **Const names must end with `Command` suffix.**

```ts
const ServeCommand = defineCommand({
  signature: "serve {--port=3000} {--host=localhost}",
  description: "Start the development server",
  handle: async (ctx) => {
    // ctx.args / ctx.options; generated help comes from the signature
    await startDevServer({
      port: Number(ctx.options.port),
      host: String(ctx.options.host),
    });
  },
});
```

Commands are discovered from `src/app/commands/` (ADR-0013) — a file there
declaring `const ServeCommand = defineCommand({...})` registers itself with
the CLI, no config array:

```
src/app/commands/
└── serve-command.ts    # exports serveCommand
```

The `kwiva` binary discovers and runs them. Help text is generated from the
signature. See `cli-reference.md`.

Docs: `06-package-map.md#kwivacli`.

## defineMcpTool

A custom agent tool from `@kwivajs/mcp` (ADR-0021). **Const names must end with
`Tool` suffix.** Custom tools are discovered from `src/app/mcp/tools/` (or an
explicit `tools: [...]` array) and bound with `registerMcpTool`:

```ts
import { defineMcpTool } from "@kwivajs/mcp";
import * as v from "valibot";

const DraftInvoiceEmailTool = defineMcpTool({
  description: "Draft a collection email",
  input: v.object({ invoiceId: v.string() }),
  ability: "invoices.read",
  handler: async ({ input, session }) => draftEmail(input.invoiceId, session),
});
```

`defineMcpTool({ description, input, ability, handler })` returns an `McpTool`;
`registerMcpTool(name, tool)` binds the const name (adding `Tool` when absent)
and `toolName(tool)` reads it back (`MCP_TOOL_SUFFIX` is `"Tool"`). Alongside
custom tools, the package generates `{model}_list/_get/_create/_update/_delete`
and `{controller}_{action}` tools for opted-in models/controllers from
`src/config/mcp.ts` (`McpConfig`); `readOnly: true` keeps only `list`/`get`.
Every tool call re-enters the ambient auth and tenant scope, checks the
`{resource}.{action}` ability, and returns `{ isError: true, content: [...] }`
tool results instead of HTTP 500s. The HTTP mount lives at `McpConfig.route`
(default `/mcp`); `kwiva mcp` serves stdio and `kwiva mcp:print-config` prints
an agent-side client config. Server-side helpers are exported from
`@kwivajs/mcp/server`.

Docs: `11-server.md#mcp`, `06-package-map.md#kwivamcp`, ADR-0021.

## definePanel* (proposed M12)

`@kwivajs/panel` supplies the single back-office surface that supersedes the
separate Studio and Admin plans. All 18 factories ship with matching `make:`
generators (ADR-0009). Const names carry the suffix below; descriptors are
discovered from their default folders and compiled into one `PanelManifest`.
Full contracts are in the Panel ADRs (ADR-0066–ADR-0079) and
`06-package-map.md`.

| Factory                      | Suffix            | Folder                        | Generator                           |
| ---------------------------- | ----------------- | ----------------------------- | ----------------------------------- |
| `definePanel`                | `Panel`           | `src/app/panel/panels`        | `kwiva make:panel`                  |
| `definePanelResource`        | `Resource`        | `src/app/panel/resources`     | `kwiva make:panel-resource`         |
| `definePanelRelationManager` | `RelationManager` | `src/app/panel/relations`     | `kwiva make:panel-relation-manager` |
| `definePanelPage`            | `Page`            | `src/app/panel/pages`         | `kwiva make:panel-page`             |
| `definePanelWidget`          | `Widget`          | `src/app/panel/widgets`       | `kwiva make:panel-widget`           |
| `definePanelAction`          | `Action`          | `src/app/panel/actions`       | `kwiva make:panel-action`           |
| `definePanelField`           | `Field`           | `src/app/panel/fields`        | `kwiva make:panel-field`            |
| `definePanelFilter`          | `Filter`          | `src/app/panel/filters`       | `kwiva make:panel-filter`           |
| `definePanelLens`            | `Lens`            | `src/app/panel/lenses`        | `kwiva make:panel-lens`             |
| `definePanelMetric`          | `Metric`          | `src/app/panel/metrics`       | `kwiva make:panel-metric`           |
| `definePanelNotification`    | `Notification`    | `src/app/panel/notifications` | `kwiva make:panel-notification`     |
| `definePanelTool`            | `Tool`            | `src/app/panel/tools`         | `kwiva make:panel-tool`             |
| `definePanelView`            | `View`            | `src/app/panel/views`         | `kwiva make:panel-view`             |
| `definePanelChart`           | `Chart`           | `src/app/panel/charts`        | `kwiva make:panel-chart`            |
| `definePanelStat`            | `Stat`            | `src/app/panel/stats`         | `kwiva make:panel-stat`             |
| `definePanelImport`          | `Import`          | `src/app/panel/imports`       | `kwiva make:panel-import`           |
| `definePanelExport`          | `Export`          | `src/app/panel/exports`       | `kwiva make:panel-export`           |
| `definePanelCommand`         | `Command`         | `src/app/panel/commands`      | `kwiva make:panel-command`          |

`definePanelScreen` is deliberately absent; screen overrides live on
`definePanelResource`. `definePanelView` supports `table`, `board`, `timeline`,
`gallery` and `split` only. There is no calendar view, page, field or widget.
UI components and icons come from `@kwivajs/ui-kit` and are not `defineX`
constructs.

Docs: `06-package-map.md#proposed-m12-product-packages`, ADR-0066–ADR-0079,
ADR-0120–ADR-0131.

## `kwiva make:*` generators

One generator per factory (catalog DoD #2). `kwiva make:<kind> <Name>` writes
the file into its default folder, refuses to overwrite an existing file, and
derives the const name from the input (kebab-case file, catalog suffix on the
const). Migrations are prefixed with a UTC-orderable timestamp.

| Generator           | Writes                      | Const             |
| ------------------- | --------------------------- | ----------------- |
| `make:config`       | `src/config/<name>.ts`      | default export    |
| `make:service`      | `src/app/services/`         | `XService`        |
| `make:model`        | `src/app/models/`           | `X` (entity name) |
| `make:controller`   | `src/app/http/controllers/` | `XController`     |
| `make:middleware`   | `src/app/http/middleware/`  | `XMiddleware`     |
| `make:contract`     | `src/app/http/contracts/`   | `XContract`       |
| `make:policy`       | `src/app/policies/`         | `XPolicy`         |
| `make:gate`         | `src/app/policies/`         | `XGate`           |
| `make:job`          | `src/app/jobs/`             | `XJob`            |
| `make:task`         | `src/app/tasks/`            | `XTask`           |
| `make:event`        | `src/app/events/`           | `XEvent`          |
| `make:listener`     | `src/app/listeners/`        | `XListener`       |
| `make:mail`         | `src/app/mail/`             | `XMail`           |
| `make:health-check` | `src/app/health/`           | `XCheck`          |
| `make:notification` | `src/app/notifications/`    | `XNotification`   |
| `make:factory`      | `src/database/factories/`   | `XFactory`        |
| `make:migration`    | `src/database/migrations/`  | `XMigration`      |
| `make:seeder`       | `src/database/seeders/`     | `XSeeder`         |
| `make:page`         | `src/ui/pages/` (`.tsx`)    | `XPage`           |
| `make:command`      | `src/app/commands/`         | `XCommand`        |
| `make:mcp-tool`     | `src/app/mcp/tools/`        | `XTool`           |

## Platform CLI commands

The M11 wave adds commands beyond the generators:

| Command                                                | Purpose                                                                                      |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `kwiva storage:sync <from> <to> [--prune] [--dry-run]` | Stream objects between named disks; skip unchanged, optionally prune extras, or preview.     |
| `kwiva storage:clear [disk] [--force]`                 | Empty a disk (default disk when omitted); `--force` skips confirmation.                      |
| `kwiva search:reindex [model]`                         | Rebuild a searchable model's `search_vector`/GIN index (all searchable models when omitted). |
| `kwiva mcp`                                            | Serve MCP tools over stdio.                                                                  |
| `kwiva mcp:print-config`                               | Print the agent-side MCP client config.                                                      |
| `kwiva doctor`                                         | Validate storage, search, and MCP config and report missing peers/drift.                     |

`kwiva config-sections` validates/initializes the `cache`, `kv`, `storage`,
`search`, and `mcp` sections during app boot.

## Helpers (plain functions, not factories)

Laravel-style helpers are ordinary exported functions — never `globalThis`.
They live in the package that owns the concern and are imported explicitly
(ADR-0023). Strings are **not** ported: use `lodash-es` and `pluralize` instead.

```ts
import { blank, collect, config, dataGet, now } from "@kwivajs/core";
import { redirect } from "@kwivajs/http";

if (blank(dataGet(user, "profile.name"))) redirect("/onboarding");
const adults = collect(users).where("age", ">=", 18).sortBy("name").all();
```

### Resilience helpers (ADR-0146)

```ts
import { bulkhead, circuitBreaker } from "@kwivajs/core";

const breaker = circuitBreaker("payments", { threshold: 5, resetMs: 30_000 });
const gate = bulkhead("payments", { limit: 10, queue: 20 });

await breaker.execute(() => gate.execute(() => chargeCard(order)));
```

`{ shared: "cache" }` coordinates breaker state through a cache `StoreDriver`'s
atomic `add`/`compareAndSet` primitives (best-effort, not a distributed
guarantee); drivers without them throw `KwivaError("CAPABILITY")`.

### Laravel → Kwiva mapping

| Laravel                                                                           | Kwiva / alternative                                               | Status                                 |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------- |
| `blank`, `filled`                                                                 | `blank`, `filled`                                                 | implemented                            |
| `value`, `with`, `tap`, `transform`, `when`                                       | `value`, `withValue`, `tap`, `transform`, `when`                  | implemented (`with` reserved in JS)    |
| `retry`, `rescue`, `throw_if`, `throw_unless`                                     | `retry`, `rescue`, `throwIf`, `throwUnless`                       | implemented                            |
| `abort`, `abort_if`, `abort_unless`                                               | `abort`, `abortIf`, `abortUnless` → `KwivaError` codes            | implemented                            |
| `env`, `config`                                                                   | `env`, `config` (+ `provideConfig` ALS scope)                     | implemented                            |
| `auth`                                                                            | `auth` (reads `auth-als.ts`)                                      | implemented                            |
| `request`                                                                         | `request` (reads `request-als.ts`)                                | implemented                            |
| `now`, `today`                                                                    | `now`, `today`                                                    | implemented                            |
| `dump`, `dd`, `info`, `logger`                                                    | `dump`, `dd` (throws `DumpError`), `info`, `logger` → core logger | implemented                            |
| `data_get`, `data_set`, `data_fill`, `data_forget`, `data_has`                    | `dataGet`, `dataSet`, `dataFill`, `dataForget`, `dataHas`         | implemented                            |
| `head`, `last`                                                                    | `head`, `last` (empty → `false`)                                  | implemented                            |
| `collect`, `Collection` (curated)                                                 | `collect`, `Collection`, `Collection.of/fromJson/times/range`     | implemented (value-oriented, ADR-0023) |
| `Arr::get/set/has/pluck/dot/undot/…`                                              | `dataGet/dataSet/dataHas/…` + native `Object`/`Array`             | covered by data helpers + JS           |
| `Str::*`, `str()`, `Stringable`                                                   | `lodash-es` (casing/truncate/deburr) + `pluralize` (inflection)   | deferred to npm                        |
| `view`, `route`, `asset`, `csrf_field`, `old`                                     | app code / existing ctx helpers                                   | deferred                               |
| `back`, `redirect`                                                                | `redirect`, `back`, `away` from `@kwivajs/http`                   | implemented                            |
| `cache`, `session` sugar                                                          | `ctx`-level APIs                                                  | deferred                               |
| `bcrypt`, `encrypt`, `decrypt`                                                    | auth/crypto packages                                              | deferred                               |
| `broadcast*`, `event`, `dispatch*`, `fake`, `report*`                             | domain packages                                                   | deferred                               |
| `optional`, `once`, `literal`, `resolve`, `policy`, `validator`, `response`       | native JS / existing factories                                    | deferred                               |
| `app`, `context`, `logger()` container                                            | `AppContext` / `ctx.context`                                      | deferred                               |
| `class_uses_recursive`, `trait_uses_recursive`, `class_basename`                  | native JS reflection                                              | n/a                                    |
| `e`, `htmlspecialchars`                                                           | `escapeHtml` from `@kwivajs/core`                                 | implemented                            |
| `Benchmark`, `Lottery`, `Pipeline`, `Sleep`, `Timebox`, `URI`, deferred functions | —                                                                 | deferred                               |

All 162 Collection methods, 24 higher-order messages and 128 fluent string
methods are individually classified as implemented / native-JS / deferred in
ADR-0023 §D4–D7.

## Audit trail (config section)

`src/config/audit.ts` configures the framework audit trail (ADR-0142). There is
no `defineX` factory: `@kwivajs/audit` owns the contract and `@kwivajs/panel`
consumes the same log.

```ts
// src/config/audit.ts
export default {
  enabled: true,
  store: "database",
  retentionDays: 365,
  redactKeys: ["password", "token", "secret"],
  includeIp: false,
  includeUserAgent: false,
};
```

| Surface                                       | Where                                                           |
| --------------------------------------------- | --------------------------------------------------------------- |
| `audit({ action, subject, changes, actor? })` | `@kwivajs/audit`                                                |
| `defineModel(..., { audited: true })`         | `@kwivajs/data` (`audit` keeps its createdBy/updatedBy meaning) |
| `createAuditLog` / `initAudit` / `pruneAudit` | `@kwivajs/audit`                                                |
| Panel audit explorer                          | `@kwivajs/panel/server`                                         |

## Testing (harness, not a factory)

`@kwivajs/testing` is the in-process harness. Its surfaces are **harness
functions**, not app-facing constructs: no `defineX`/`make:` pair applies
(coding-standard rule 5), but the package still has a package-map entry,
this catalog entry, and tests (ADR-0024).

```ts
import { withApp, defineFactory, fakeQueue } from "@kwivajs/testing";

test(
  "create + list a todo",
  withApp(async ({ client, server, registry }) => {
    await client.TodosController.create({ body: { title: "Ship v1" } });
    const rows = await client.TodosController.list();
    expect(rows[0].title).toBe("Ship v1");
    // `server.handle(request)` is available for raw web-standard requests.
  })
);
```

| Surface                                     | Purpose                                                                                                                                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `withApp(fn, options?)`                     | Boots the app in-process (config, discovery, controllers, pages, policies, DB), yields `{ server, handler, client, registry, config, manifest }`, then tears down every module global. Fresh PGLite by default; `db: false` opts out. Nested calls throw. |
| `createTestClient(server, options?)`        | Configures the `@kwivajs/client` singleton with the in-process `instance` transport; route map from options or the generated `route-tree.gen.ts`.                                                                                                         |
| `@kwivajs/testing/boot` → `bootAppFromRoot` | The shared boot seam used by `kwiva dev` and `withApp` (ADR-0024).                                                                                                                                                                                        |
| Re-exports                                  | `defineFactory` (`@kwivajs/data`), `setupTestDb`/`teardownTestDb`/`truncateAll` (`@kwivajs/data/testing`), `fakeQueue` (`@kwivajs/jobs`), event fakes (`@kwivajs/events`).                                                                                |

Factories remain owned by `@kwivajs/data` (`defineFactory`, F-DX-04 resolved) —
the harness re-exports them, it does not reimplement them.

## Appendix — construct ownership

| Construct                  | Owner package | Const suffix      |
| -------------------------- | ------------- | ----------------- |
| defineApp                  | core          | —                 |
| defineModule               | core          | `Module`          |
| defineConfig               | core          | —                 |
| defineController           | http          | `Controller`      |
| defineContract             | http          | —                 |
| defineMiddleware           | http          | `Middleware`      |
| defineHealthCheck          | http          | `Check`           |
| defineRoute                | http          | —                 |
| defineModel                | data          | _(entity name)_   |
| defineMigration            | data          | —                 |
| defineSeeder               | data          | —                 |
| definePolicy               | auth          | `Policy`          |
| defineGate                 | auth          | `Gate`            |
| defineService              | core          | `Service`         |
| definePage                 | ui            | —                 |
| defineJob                  | jobs          | `Job`             |
| defineTask                 | jobs          | `Task`            |
| defineEvent                | events        | `Event`           |
| defineMail                 | mail          | `Mail`            |
| defineNotification         | notifications | `Notification`    |
| defineCommand              | cli           | `Command`         |
| defineMcpTool              | mcp           | `Tool`            |
| definePanel                | panel         | `Panel`           |
| definePanelResource        | panel         | `Resource`        |
| definePanelRelationManager | panel         | `RelationManager` |
| definePanelPage            | panel         | `Page`            |
| definePanelWidget          | panel         | `Widget`          |
| definePanelAction          | panel         | `Action`          |
| definePanelField           | panel         | `Field`           |
| definePanelFilter          | panel         | `Filter`          |
| definePanelLens            | panel         | `Lens`            |
| definePanelMetric          | panel         | `Metric`          |
| definePanelNotification    | panel         | `Notification`    |
| definePanelTool            | panel         | `Tool`            |
| definePanelView            | panel         | `View`            |
| definePanelChart           | panel         | `Chart`           |
| definePanelStat            | panel         | `Stat`            |
| definePanelImport          | panel         | `Import`          |
| definePanelExport          | panel         | `Export`          |
| definePanelCommand         | panel         | `Command`         |
| defineSubscriber           | events        | —                 |
| defineIsland               | ui            | —                 |
| defineConversions          | image         | —                 |

`defineApp`, `defineRoute`, `defineSubscriber`, `defineIsland` and
`defineConversions` are the five app-facing factories without `make:*`
generators; the other 39 map to the CLI generator registry, including all 18
proposed `definePanel*` factories.
Provider-adapter builders (`createBetterAuthProvider`,
`createMailTransportDefinition`, `createPgBossQueue`, `createRedisStore`, and
the package installers) are internal and never listed here.

## Definition of done for a new construct

1. Factory in its owning package.
2. `kwiva make:<construct>` generator in the CLI.
3. Register step: discovered from its default folder; explicit `defineApp`
   arrays only for units outside the app tree (ADR-0013).
4. Entry in this catalog, the package map, and the doc that covers it.
5. A gate or test that exercises it (feature test).
