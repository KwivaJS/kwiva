# helpdesk-app

Broadest Kwiva reference app: tickets, workspaces, tenancy, SSR pages, typed
client, sessions/policies, events, jobs/tasks, durable queue, mail, storage,
cache/KV, search, MCP and CLI commands.

## Run

```bash
bun install
bun run dev            # kwiva dev (kernel + shared boot seam)
bun run typecheck
bun test
```

Hermetic defaults: PGLite database, in-process queue, memory mail/cache/KV,
local disks under `storage/`. Set `DATABASE_URL` to enable the pg-boss durable
queue; see `.env.example` for the other opt-in providers.

## Feature map

| Feature                  | Where                                         |
| ------------------------ | --------------------------------------------- |
| App + kernel composition | `bootstrap/app.ts`, `bootstrap/server.ts`     |
| Config sections          | `src/config/*.ts`                             |
| Models, auto REST, FTS   | `src/app/models/`, `src/database/migrations/` |
| Services + tenancy       | `src/app/services/`                           |
| Policies/gates           | `src/app/policies/`                           |
| Auth store, middleware   | `src/app/auth/`                               |
| Custom workflow routes   | `src/app/http/`                               |
| Events + bus + listeners | `src/app/events/`                             |
| Mail                     | `src/app/mail/`                               |
| Jobs/tasks               | `src/app/jobs/`, `src/app/tasks/`             |
| MCP tools                | `src/app/mcp/tools/`                          |
| CLI commands             | `src/app/commands/`                           |
| Pages/layouts            | `src/ui/`                                     |
| Tests                    | `test/`                                       |

The composition root uses the shared `bootAppFromRoot` seam with additive
`openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options; migrations
and auth/MCP controllers are app-specific and wired only here.
