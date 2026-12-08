# Deployment (Bun-first)

Kwiva ships one recommended topology: a **Bun server** running the app's
composition root, a built client bundle, and a reverse proxy in front. There is
no preset system and no portability layer — Bun is the runtime (R-13,
[21](../../engineering/v1-readiness/21-deferred-features.md)).

## Topology

```
internet → reverse proxy (TLS, static assets) → Bun app server (PORT) → data stores
                                                       │
                                                  /health probe
```

Nitro-style presets, `node:` server adapters and "deploy anywhere" abstractions
are explicitly rejected. Run Bun, run the app, put a proxy in front.

## Build and install

```bash
bun install --frozen-lockfile
bun run build      # client bundle under src/.kwiva/dist
bun run typecheck
bun test
PORT=3000 bun bootstrap/server.ts
```

The scaffold's `bootstrap/server.ts` calls `startApp()` from `@kwiva/cli`,
which assembles the kernel, installs config sections, mounts discovered units,
listens on `PORT`, and returns a handle whose `close()` drains pending work,
stops the server, disposes the kernel and closes the app-owned database
(ADR-0137). Page-bearing apps must run `bun run build` before starting the
server so the client manifest exists; controller-only APIs need no bundle.

`kwiva dev` is for development only: it adds the dev-assets controller, a
reload script and a watch supervisor. Do not deploy through it.

## Environment and secrets

Configuration is read from `src/config/*.ts` with environment overrides
(merge order: env > section file > defaults). Secrets belong in environment
variables, never in source or committed `.env` files. The scaffold writes an
`.env.example` documenting `PORT` and `APP_KEY`; generate the key with
`kwiva key:generate`.

| Variable       | Purpose                                                      |
| -------------- | ------------------------------------------------------------ |
| `PORT`         | Listen port for `bootstrap/server.ts` (default 3000)         |
| `APP_KEY`      | Session/cookie signing key                                   |
| `DATABASE_URL` | Production Postgres connection (dev uses PGLite from config) |
| `NODE_ENV`     | Build-time `process.env.NODE_ENV` for the client bundle      |

Config sections typed by packages (`database`, `auth`, `storage`, `cache`,
`kv`, `search`, `mcp`, `openapi`) are validated at boot; a bad value fails
startup rather than silently defaulting.

## Reverse proxy

Terminate TLS, serve `src/.kwiva/dist` assets with long cache headers, and
proxy dynamic requests to the Bun server. Kwiva derives the client address from
`X-Forwarded-For` / `X-Real-IP`; only trust those headers when the proxy is the
sole ingress — otherwise spoofing is possible. Rate limiting and CSRF use
`ctx.ip`, so an untrusted proxy header weakens both. Preserve the `Upgrade`
headers for WebSocket routes; the pinned Elysia beta handles upgrades on Bun
1.4 (see ADR-0136 for the version risk acceptance).

## Health checks

Expose a cheap, unauthenticated route that does not touch the database or
session store:

```ts
import { defineController } from "@kwiva/http";

export const HealthController = defineController({
  routes: (api) => {
    api.get("/health", (ctx) =>
      ctx.json({ status: "ok", uptime: process.uptime() })
    );
  },
});
```

`examples/helpdesk-app/src/app/http/controllers/health.ts` ships this exact
pattern. Point process-manager liveness at `/health`; use a separate, deeper
check for database readiness if the platform requires one.

## Shutdown

Send `SIGTERM` on redeploy or scale-down. The generated server entry and the
example servers register both `SIGINT` and `SIGTERM` and call the coordinated
shutdown handle. It drains `waitUntil` tasks, stops accepting connections,
disposes kernel units in reverse order, then closes the app-owned database
(ADR-0137). Allow the drain a bounded timeout before forcing `SIGKILL`; a
hard kill drops in-flight work.

`kwiva dev` uses the same shutdown path for its supervised child, so a rebuild
does not leak a listening process.

## Production checklist

- [ ] Pinned dependencies installed with `--frozen-lockfile`.
- [ ] Client bundle built; asset manifest present.
- [ ] Secrets supplied via environment; no committed `.env`.
- [ ] Proxy trusts forwarded headers only at the ingress.
- [ ] `/health` responds 200 without auth.
- [ ] `SIGTERM` drains and exits; process manager waits for exit.
- [ ] No public performance claim without identical-hardware measurement
      ([23](../engineering/v1-readiness/23-performance-benchmark-plan.md)).

Cross-references: [11-server.md](11-server.md),
[project-structure.md](project-structure.md),
[ADR-0136](adr/ADR-0136-elysia-beta-risk-acceptance.md),
[ADR-0137](adr/ADR-0137-app-owned-database-and-shutdown.md).
