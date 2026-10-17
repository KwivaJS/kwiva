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
// bootstrap/app.ts
export const app = defineApp({ name: "kwiva-app" });
```

| Folder                     | Discovered  |
| -------------------------- | ----------- |
| `src/app/models`           | models      |
| `src/app/services`         | services    |
| `src/app/http/controllers` | controllers |
| `src/app/http/middleware`  | middleware  |
| `src/app/policies`         | policies    |
| `src/app/jobs`             | jobs        |
| `src/app/events`           | events      |
| `src/app/tasks`            | tasks       |
| `src/app/commands`         | commands    |
| `src/ui/pages`             | pages       |

Explicit arrays (`models: [...]`, `controllers: [...]`, …) are **additive** —
they register units that live outside the app tree (e.g. a controller shipped
by a package). A unit referenced twice registers once; identity is the const
name. `providers` is not an option: a `database` config section registers the
data provider, an `auth` section registers the sessions provider.

Registers into: the app kernel. Docs: `01-executive-summary.md`,
`project-structure.md`, ADR-0013.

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

Docs: `11-server.md#routing`, `11-server.md#websocket-routes`, ADR-0007.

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

Docs: `11-server.md#middleware-and-auth`.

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

Docs: `10-database.md#models`, `10-database.md#query-builder`.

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

Docs: `11-server.md#middleware-and-auth`.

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

## Identity flows (login, logout, register)

Fortify-style session establishment over the auth config section
(`11-server.md#login-logout-and-register-endpoints`):

```ts
await attempt({ email, password, remember }); // → { ok, user, session, setCookie, rememberCookie? }
await login(user, { remember }); // post-register / OAuth (no verification)
await logout(sessionId); // → both clear-cookie headers
await rotateSession(sessionId); // fixation protection
```

`createAuthController()` mounts `POST /auth/login` (uniform 401, 429
lockout, 5/60s default per IP+email), `POST /auth/logout`, and
`POST /auth/register` (requires `auth.register.createUser`; auto-login).
`guestOnly()` guards login/register surfaces (anonymous proceeds,
authenticated redirects or 409s).

Docs: `11-server.md#sessions`, `11-server.md#requireauth-guestonly-and-usesession`.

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

The typed client and data hooks ship from `@kwiva/client` as a **singleton**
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
} from "@kwiva/client";
await client.PostsController.get({ params: { id } }); // typed input/output
const posts = useList("PostsController.list", { query: { page: 1 } });
const form = useForm({ title: "" });
await form.post("PostsController.create"); // 422 → form.errors
```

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

The const reference is the identity — no string name argument. Payloads are
generic records (`defineEvent<T extends Record<string, unknown>>`); an
optional Standard Schema `schema` validates payloads before fan-out
(`ValidationError` with `fields`). `emit` delivers in-process to every
subscriber; `emitUntil` resolves the first non-`undefined` response in
registration order (aborting on error); `emitIf`/`emitUnless` gate on a
boolean. `queued: true` and the transactional outbox are accepted with
pass-through behavior until the broker lands. `EventsConfig`
(`@kwiva/events`) is the future `src/config/events.ts` section type.

Docs: `06-package-map.md#kwivaevents`.

### defineListener

Named listener units with auto-subscription.
**Const names must end with `Listener` suffix.**

```ts
const SendWebhookListener = defineListener({
  on: MessagePostedEvent,
  shouldHandle: (e) => e.roomId !== "muted",
  handle: async (e) => {
    /* ... */
  },
  failed: (e, error) => {
    /* ... */
  },
  queue: { tries: 3, backoff: "exponential" },
});
```

Defining a listener subscribes it to its event; `unsubscribe()` detaches it.
`failed` observes handle failures (which still surface from `emit`); `queue`
records deferred-delivery metadata honored by the M6 dispatcher (in-process
until then).

### Event broadcasting

Declarative broadcasting on `defineEvent`, mapped onto `@kwiva/http`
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
import { fakeEvents, assertEmitted, restoreEvents } from "@kwiva/events";

fakeEvents(MessagePostedEvent);
await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
assertEmitted(MessagePostedEvent, (e) => e.roomId === "r");
restoreEvents();
```

Emissions are recorded instead of delivered while faked; `assertNotEmitted`
and `assertNothingEmitted` complete the set.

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
orchestration from `@kwiva/jobs`:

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
(helpers: `renderString`, `escapeHtml` from `@kwiva/mail`). `html`/`text`
alternatives and `markdown` sources (rendered with string components
`mailButton`, `mailPanel`, `mailTable` — no JSX) build the HTML body.
The envelope carries `from` (defaults to `MailConfig.from`), `cc`, `bcc`,
`replyTo` (named addresses supported), plus `tags`, `metadata`, and
`attachments` (`Attachment.fromPath`/`fromData`). Dispatch runs over the
`Transport` seam (`MemoryTransport`, `ConsoleTransport`;
SMTP/SendGrid/Resend are documented future transports):
`Mail.to(user).send(data)` delivers now, `.queue(data)` records background
intent (in-process until M6), `.later(ms, data)` waits first; pass a
transport per call or set the default with `setTransport()`. Empty recipients
throw `ValidationError`; transport failures surface as typed `KwivaError`.
`MailConfig` (`@kwiva/mail`) is the future `src/config/mail.ts` section type.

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

## defineCommand

CLI command definitions. **Const names must end with `Command` suffix.**

```ts
const ServeCommand = defineCommand({
  name: "serve",
  description: "Start the development server",
  options: {
    port: { type: "option", description: "Port to listen on", default: "3000" },
    host: {
      type: "option",
      description: "Host to bind to",
      default: "localhost",
    },
  },
  handler: async (options) => {
    // options.port, options.host — typed
    await startDevServer({ port: Number(options.port), host: options.host });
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

The `kwiva` binary discovers and runs them. Commands with options are
typed by their option definitions; help text is generated automatically.

Docs: `06-package-map.md#kwivacli`.

## Appendix — construct ownership

| Construct        | Owner package | Const suffix    |
| ---------------- | ------------- | --------------- |
| defineApp        | core          | —               |
| defineConfig     | core          | —               |
| defineController | http          | `Controller`    |
| defineMiddleware | http          | `Middleware`    |
| defineRoute      | http          | —               |
| defineModel      | data          | _(entity name)_ |
| defineMigration  | data          | —               |
| defineSeeder     | data          | —               |
| definePolicy     | auth          | `Policy`        |
| defineGate       | auth          | `Gate`          |
| defineService    | core          | `Service`       |
| definePage       | ui            | —               |
| defineJob        | jobs          | `Job`           |
| defineTask       | jobs          | `Task`          |
| defineEvent      | events        | `Event`         |
| defineMail       | mail          | `Mail`          |
| defineCommand    | cli           | `Command`       |

## Definition of done for a new construct

1. Factory in its owning package.
2. `kwiva make:<construct>` generator in the CLI.
3. Register step: discovered from its default folder; explicit `defineApp`
   arrays only for units outside the app tree (ADR-0013).
4. Entry in this catalog, the package map, and the doc that covers it.
5. A gate or test that exercises it (feature test).
