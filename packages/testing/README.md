# @kwivajs/testing

The in-process test harness for Kwiva. `withApp` boots the real application
without listening on a port, gives the test an in-process HTTP client, and
resets a fresh PGLite database per test by default.

No engine is imported here: `@kwivajs/testing` re-exports the data lifecycle and
the fakes owned by their packages.

## Install

```bash
bun add -d @kwivajs/testing
```

## What it owns

- `withApp(fn, options)` — boot discovery, config, the HTTP server and the
  client singleton in-process, run the callback, then tear everything down.
- `createTestClient(server, options)` — point the `@kwivajs/client` singleton at
  an in-process server instead of the network.
- `createHttpHelpers(handler)` — plain `get`/`post`/`put`/`patch`/`delete`
  helpers over any request handler.
- `bootAppFromRoot(root, options)` — the boot seam shared with the dev server.
- The per-test database lifecycle re-exported from `@kwivajs/data/testing`:
  `setupTestDb`, `teardownTestDb`, `truncateAll`.
- Fakes re-exported for ergonomics: `defineFactory`, `fakeQueue`, `fakeEvents`,
  `fakeFor`, `emittedEvents`, `assertEmitted`, `assertEmittedTimes`,
  `assertListening`, `assertNotEmitted`, `assertNothingEmitted`,
  `restoreEvents`, `resetEvents`.

## Usage

### Boot the app

```ts
import { withApp } from "@kwivajs/testing";

test(
  "create + list a todo",
  withApp(async ({ client }) => {
    await client.TodosController.create({ body: { title: "Ship v1" } });
    const rows = await client.TodosController.list();
    expect(rows[0].title).toBe("Ship v1");
  })
);
```

The callback receives:

| Field      | What it is                                               |
| ---------- | -------------------------------------------------------- |
| `server`   | The HTTP server, never listened; call `handle(request)`. |
| `handler`  | Web-standard `(request) => Response` entry.              |
| `http`     | `get`/`post`/`put`/`patch`/`delete` over the handler.    |
| `client`   | The typed in-process client singleton.                   |
| `registry` | The assembled unit registry from discovery.              |
| `config`   | The loaded `src/config/*.ts` definition.                 |
| `manifest` | The route manifest returned by boot.                     |

### Raw HTTP

```ts
import { withApp } from "@kwivajs/testing";

test(
  "rejects a bad payload",
  withApp(async ({ http }) => {
    const response = await http.post("/api/todos", {
      body: JSON.stringify({}),
      headers: { "content-type": "application/json" },
    });
    expect(response.status).toBe(422);
  })
);
```

### Options

```ts
await withApp(fn, {
  cwd: process.cwd(),
  db: true, // fresh in-memory PGLite (default true); false to skip
  services: { Mail: mailDouble },
  state: { feature: "beta" },
  routes: { "TodosController.list": { method: "GET", path: "/api/todos" } },
  extraControllers: [{ name: "HealthController", controller: health }],
});
```

Nested `withApp` calls throw by default (the harness is sequential per test
file); pass `nesting: "reuse"` to join the active boot.

### Fakes

```ts
import { assertEmitted, fakeEvents, fakeQueue } from "@kwivajs/testing";

const queue = fakeQueue();
const events = fakeEvents();

await doWork();

queue.assertDispatched(SendEmailJob);
assertEmitted(MessagePostedEvent, { roomId: "room-1" });
queue.restore();
events.restore();
```

## Main exports

`withApp`, `createTestClient`, `createHttpHelpers`, `bootAppFromRoot`,
`setupTestDb`, `teardownTestDb`, `truncateAll`, `defineFactory`, `fakeQueue`,
`fakeEvents`, `fakeFor`, `emittedEvents`, `assertEmitted`,
`assertEmittedTimes`, `assertListening`, `assertNotEmitted`,
`assertNothingEmitted`, `restoreEvents`, `resetEvents`, and the `WithApp*`,
`TestClient*`, `HttpHelpers` and `BootedRoot` types.

Subpath export: `@kwivajs/testing/boot` (`bootAppFromRoot`).

## Documentation

- <https://kwiva.js.org>
- [Testing with `withApp`](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#testing)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivatesting--test-harness)
