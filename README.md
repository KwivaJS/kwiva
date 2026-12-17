# Kwiva

**Build more. Wire less. Ship faster.**

Kwiva is a full-stack TypeScript application framework built for Bun. It brings the essential building blocks of modern application development into one cohesive, convention-driven ecosystem, so you can build typed HTTP and RPC APIs, server-rendered applications, background jobs, durable workflows, event-driven systems, MCP tools, and more using one application structure, one declaration style, and one toolchain.

Instead of assembling and maintaining a collection of disconnected libraries, Kwiva gives your application a unified foundation with integrated infrastructure, shared context, and end-to-end TypeScript support.

Less configuration. Less boilerplate. Fewer moving parts. More time building products that matter.

**Designed for developer productivity. Built for modern application development.**

<p align="center">
  <a href="https://kwiva.js.org">Documentation</a> ·
  <a href="docs/framework/README.md">Framework Specification</a> ·
  <a href="examples/helpdesk-app">Example Application</a> ·
  <a href="https://github.com/KwivaJS/kwiva">GitHub</a>
</p>

---

## What is Kwiva?

Kwiva is an opinionated application framework for building modern, full-stack TypeScript applications on Bun.

It emphasizes developer experience and application organization while embracing Bun's runtime, tooling, and ecosystem.

The goal is straightforward: provide a consistent way to build, organize, operate, and extend an application without forcing developers to manually connect every underlying infrastructure component.

Kwiva applications are built around a few fundamental ideas:

- **Convention over configuration.** Application components are discovered from conventional directories. Developers declare application units instead of maintaining extensive registration and wiring files.
- **A consistent declaration model.** Controllers, models, middleware, policies, jobs, events, workflows, pages, commands, and other application constructs use framework-defined `defineX` factories.
- **Framework-owned infrastructure.** Application code imports `@kwivajs/*` packages rather than depending directly on underlying infrastructure engines and drivers.
- **End-to-end type safety.** Application contracts, HTTP routes, client APIs, configuration, and UI declarations share TypeScript types.
- **Integrated capabilities.** HTTP, persistence, authentication, UI, background processing, storage, notifications, and other capabilities are designed to work together.
- **Bun-native tooling.** Bun serves as the runtime, package manager, test runner, and bundler.

Kwiva is suitable for API backends, server-rendered applications, internal business tools, and modular applications that need room to grow.

## Why Kwiva?

Building a modern application should not require spending most of your development time assembling infrastructure, connecting libraries, maintaining boilerplate, and making unrelated systems work together.

Kwiva takes a different approach: essential capabilities are already designed to work together, with consistent APIs, predictable conventions, shared types, and an integrated toolchain. The result is a simpler path from a new project to a complete, maintainable application.

### Built for developer productivity

Kwiva prioritizes an intuitive development experience. Its conventions, declaration APIs, project structure, and CLI are designed to make common development tasks straightforward.

- Minimal application setup.
- Consistent `defineX` declarations.
- Automatic discovery of application components.
- Predictable project organization.
- Strong TypeScript inference.
- Integrated CLI commands.
- Less repetitive configuration.
- Clear application boundaries.

### Everything works together

HTTP, data, authentication, UI, events, jobs, workflows, mail, storage, notifications, auditing, and internationalization are designed around shared application context, configuration, and types.

You spend less time integrating infrastructure and more time implementing business functionality.

### Performance-oriented by design

Kwiva is built specifically for Bun, and performance and efficient application execution are important design priorities. Its architecture emphasizes:

- A lightweight application foundation.
- Efficient request handling.
- Minimal application wiring.
- Controlled package dependencies.
- Optimized development and build workflows.
- Explicit application boundaries.
- Efficient background processing.
- Performance-conscious implementation.

The repository includes a benchmark harness for evaluating framework performance. Performance claims should be based on reproducible measurements and published benchmark results rather than unverified speed rankings.

### Enterprise application architecture

Kwiva provides a structured foundation for applications that need to evolve beyond their initial implementation. Its architecture supports:

- Modular application organization.
- Multi-tenant application context.
- Authentication and authorization.
- Typed application contracts.
- Data persistence and transactions.
- Background processing and scheduling.
- Durable workflows.
- Auditing and operational visibility.
- Automated testing.
- Controlled package boundaries.

These capabilities help teams establish consistent engineering practices as their applications grow.

### Easy to adopt, easy to maintain

Kwiva is designed to make the first experience approachable without sacrificing the structure required for larger applications. Create an application, install its dependencies, start the development server, and begin building. You do not need to assemble a large collection of application infrastructure before writing your first feature.

---

## What you can build

Kwiva is designed for teams building a wide range of modern software products.

<details>
<summary>API platforms and backend services</summary>

Build structured HTTP and RPC APIs with typed contracts, authentication, middleware, validation, and integrated API documentation.

</details>

<details>
<summary>Full-stack web applications</summary>

Build server-rendered applications with file-based routing, layouts, document rendering, client navigation, and hydration.

</details>

<details>
<summary>Enterprise and business applications</summary>

Organize complex business functionality into feature modules with shared context, data models, permissions, and application services.

</details>

<details>
<summary>Multi-tenant platforms</summary>

Build applications with tenant-aware request and application contexts, authentication scopes, and organization permissions.

</details>

<details>
<summary>Real-time applications</summary>

Implement WebSocket routes, channels, presence, and broadcasting for applications that require real-time communication.

</details>

<details>
<summary>Event-driven applications</summary>

Build event-based functionality using domain events, listeners, subscribers, and an outbox.

</details>

<details>
<summary>Background processing and automation</summary>

Execute queued jobs, scheduled tasks, job chains, batches, retries, and durable workflows.

</details>

<details>
<summary>AI-enabled applications and integrations</summary>

Expose application capabilities through MCP tools and integrate them into broader AI-enabled workflows.

</details>

---

## Features and capabilities

Kwiva provides an integrated set of application capabilities through its modular package ecosystem.

### 1. Application foundation

The foundation of every Kwiva application, provided by the core package.

- `defineApp` application declaration.
- Convention-based application discovery.
- Typed configuration sections and boot-time configuration loading.
- Application and request context.
- Tenant and authentication scopes.
- Structured logging.
- Typed application errors.
- Lifecycle hooks.
- Cache and key-value storage facades.
- Memory, file, Redis, and Postgres-backed drivers.
- Feature modules through `defineModule`.

### 2. HTTP and API development

Build structured HTTP applications with controllers, middleware, typed contracts, and integrated API tooling.

- Controllers and route declarations.
- Middleware and route-level configuration.
- Typed request and response contracts.
- OpenAPI documentation.
- WebSocket routes and channels.
- Presence and broadcasting.
- Signed URLs and request-safety middleware.
- Idempotency.
- Webhook handling.
- Maintenance mode.
- API versioning.
- HTTP caching.
- Automatically exposed model REST endpoints with per-model query allowlists.

### 3. Data and persistence

Work with application data through framework-owned model and persistence APIs.

- Model declarations through `defineModel`.
- Fluent typed query builder.
- Model relationships.
- Model hooks and scopes.
- Database migrations.
- Seeders and factories.
- Database transactions.
- Postgres full-text search.
- Embedded Postgres-compatible infrastructure for hermetic development and testing.
- Production Postgres connectivity.

### 4. Authentication and authorization

Build secure, access-controlled applications with session management and authorization primitives.

- Session management.
- `requireAuth` and `guestOnly` middleware.
- Authorization policies.
- Row-aware access control.
- Gates and ability checks.
- Client-side session hooks.
- Client-side permission hooks.
- Administrative permissions.
- Organization permissions.
- Secondary session storage.

### 5. Full-stack UI

Create server-rendered applications with an integrated UI development experience.

- `definePage` page declarations.
- File-based routing, where the file path determines the route.
- Path-scoped layouts.
- Server-side rendering.
- Document and head management.
- Islands and hydration.
- Client-side navigation.
- Hashed build assets.
- SEO-oriented document rendering.

### 6. Events and background processing

Move work beyond the HTTP request lifecycle.

- Domain events.
- Event listeners.
- Event subscribers.
- Event outbox.
- Event fakes for testing.
- Queued jobs.
- Job chains.
- Job batches.
- Retries and throttling.
- Background workers.
- Cron scheduling.
- Durable, resumable workflows backed by Postgres.

### 7. Mail and notifications

Implement application communication through consistent declarations and APIs.

- Mailable declarations.
- Markdown email rendering.
- HTML email rendering.
- Pluggable mail transports.
- Attachments.
- Multi-channel notifications.
- Mail notifications.
- Database notifications.
- Broadcast notifications.
- Webhook notifications.

### 8. Storage and media

Manage files and media through integrated application APIs.

- Storage disks.
- Local storage.
- Memory storage.
- Cloud storage integrations.
- Configurable storage drivers.
- Image processing.
- Image conversions.
- Storage integration.

### 9. Auditing and internationalization

Support application accountability and localization.

- Append-only audit events.
- Audit event redaction.
- Hash chaining.
- Retention policies.
- Locale catalogs.
- Translation.
- Pluralization.
- Request locale resolution.

### 10. AI and application integrations

Make application capabilities accessible through standardized integration interfaces.

- MCP tools.
- Model-backed tools.
- Controller-backed tools.
- Custom `defineMcpTool` declarations.

### 11. Developer tooling and testing

A unified CLI and testing experience for everyday application development.

- Application scaffolding.
- Code generators.
- Development server.
- Production builds.
- Type checking.
- Application tests.
- Database migrations.
- Database seeding.
- Queue management.
- Scheduled task management.
- MCP commands.
- Workflow commands.
- In-process application testing through `withApp`.

---

## A developer experience designed to stay out of your way

Kwiva is built around a simple development philosophy: common application tasks should feel consistent, predictable, and easy to understand.

### One declaration style

Application-facing constructs use a consistent `defineX` convention.

```ts
defineApp(...)
defineController(...)
defineModel(...)
defineMiddleware(...)
definePolicy(...)
defineEvent(...)
defineListener(...)
defineJob(...)
defineWorkflow(...)
defineCommand(...)
definePage(...)
defineMcpTool(...)
```

The same declaration philosophy is used across application capabilities, reducing the number of different concepts developers need to learn.

### Automatic application discovery

Put application components in their conventional directories and let Kwiva discover them. You do not need to maintain extensive registration files or manually connect every application unit.

### TypeScript throughout

Kwiva is designed for strict TypeScript development. Types flow through application configuration, route contracts, client APIs, and UI functionality.

### A predictable project structure

Every application follows a consistent organization, making it easier to navigate unfamiliar projects, collaborate, and maintain features.

### A unified CLI

The `kwiva` CLI brings common application development operations into one place: create applications, run development servers, generate application components, execute tests, build projects, and manage background processing through consistent commands.

---

## Requirements

Before creating a Kwiva application, ensure the following requirements are met.

| Requirement      | Details                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| Runtime          | Bun `>= 1.4.0`                                                             |
| Language         | TypeScript                                                                 |
| Database         | Optional for basic development; Postgres is required for durable workflows |
| Package manager  | Bun                                                                        |
| Operating system | Bun-supported platforms                                                    |

### Database configuration

Kwiva supports development without an externally configured database. When `DATABASE_URL` is unset, an embedded Postgres-compatible engine runs in memory. This is the default hermetic environment used for tests.

For applications that require persistent production data, configure a real Postgres connection through `DATABASE_URL`. Durable workflows require Postgres.

Optional integrations such as mail providers, object storage, and shared cache infrastructure can be enabled through configuration and environment variables when needed.

---

## Get started in seconds

### Create your first application

```bash
bun x kwiva new my-app
```

### Move into the application directory

```bash
cd my-app
```

### Install dependencies

```bash
bun install
```

### Start the development server

```bash
bun run dev
```

Your application is now available at:

```text
http://localhost:3000
```

### Run your tests

```bash
bun run test
```

That's it. You have a working Kwiva application, runnable without edits.

### Available application commands

```bash
bun run dev        # Start the development server
bun run start      # Start the production application
bun run build      # Build the application
bun run test       # Run application tests
bun run typecheck  # Check TypeScript types
```

### What gets generated?

The Kwiva CLI creates a ready-to-run application with:

- Application bootstrap (`src/bootstrap/app.ts`).
- Strict TypeScript configuration.
- Typed configuration sections.
- Welcome controller.
- Root UI layout.
- Database migration index.
- Initial application test.
- Environment variable example.
- Git ignore configuration.
- Application package manifest.
- Project README.

The generated application gives you a structured starting point without requiring extensive manual configuration.

---

## See how simple it is

### 1. Declare your application

Your application starts with `defineApp`.

```ts
// src/bootstrap/app.ts

import { defineApp } from "@kwivajs/core";

export const app = defineApp({
  name: "my-app",
});
```

This is the central application declaration. Kwiva handles conventional application discovery and initialization.

### 2. Create a controller

Declare application routes in a structured controller.

```ts
// src/app/http/controllers/posts.ts

import { requireAuth } from "@kwivajs/auth";
import { defineController } from "@kwivajs/http";

export const PostsController = defineController({
  prefix: "/posts",

  routes: (api) => {
    api.get("/:id", getPost);

    api.post("/:id/comments", {
      input: createCommentInput,
      output: commentView,
      middleware: [requireAuth()],
      handler: createComment,
    });
  },
});
```

Routes, contracts, middleware, and handlers stay organized within one declaration.

### 3. Consume your API with full typing

Use the typed client to interact with your application API.

```ts
import { client } from "@kwivajs/client";

const post = await client.PostsController.get({
  params: { id },
});
```

Your application API and client can share the same route definitions and types.

**Explore the [official documentation](https://kwiva.js.org) for complete examples, configuration options, and API references.**

---

## Application structure

Kwiva uses convention-based discovery to keep application code organized.

A generated application starts with a structure similar to:

```text
my-app/
├── src/
│   ├── bootstrap/
│   │   └── app.ts
│   ├── config/
│   │   ├── app.ts
│   │   ├── auth.ts
│   │   ├── cache.ts
│   │   ├── database.ts
│   │   ├── kv.ts
│   │   ├── mcp.ts
│   │   └── storage.ts
│   ├── app/
│   │   └── http/
│   │       └── controllers/
│   │           └── welcome.ts
│   ├── database/
│   │   └── migrations/
│   │       └── index.ts
│   └── ui/
│       └── layouts/
│           └── root.tsx
├── test/
│   └── welcome.test.ts
├── .env.example
├── .gitignore
├── tsconfig.json
├── package.json
└── README.md
```

As your application grows, additional conventional directories accommodate its application units.

```text
src/
├── app/
│   ├── models/              # defineModel
│   ├── services/            # defineService
│   ├── policies/            # definePolicy
│   ├── events/              # defineEvent
│   ├── listeners/           # defineListener
│   ├── jobs/                # defineJob
│   ├── tasks/               # defineTask
│   ├── workflows/           # defineWorkflow
│   ├── commands/            # defineCommand
│   ├── mcp/
│   │   └── tools/           # defineMcpTool
│   ├── notifications/       # defineNotification
│   └── http/
│       ├── controllers/     # defineController
│       ├── middleware/      # defineMiddleware
│       └── contracts/       # defineContract
├── config/                  # Typed configuration sections
├── database/
│   ├── migrations/          # defineMigration
│   ├── seeders/             # defineSeeder
│   └── factories/           # defineFactory
├── ui/
│   ├── pages/               # definePage
│   ├── layouts/             # Layout components
│   └── components/
├── modules/
│   └── <scope>/             # Feature modules
└── lang/
    └── <locale>/            # Internationalization catalogs
```

### How discovery works

Most application units are declared using their corresponding `defineX` factory and placed in their conventional directory. For example: `PostController`, `InvoicePolicy`, `SendWelcomeEmailJob`.

Configuration sections under `src/config/`, UI layouts under `src/ui/layouts/`, and the typed client singleton are plain files or folders rather than factory declarations.

Feature modules use `defineModule` and live under `src/modules/<scope>/`, allowing related application capabilities to be organized together.

### Application imports

The generated TypeScript configuration maps `#/*` to `src/*`, allowing stable application-root imports:

```ts
import { something } from "#/app/services/something";
import { anotherThing } from "#/modules/billing/another-thing";
import { Page } from "#/ui/components/page";
```

Use relative imports for sibling files within the same directory:

```ts
import { something } from "./contracts";
```

---

## Architecture

Kwiva is organized as a collection of framework-owned packages under the `@kwivajs/*` npm scope. Application code interacts with these packages through their public APIs, and underlying infrastructure engines are encapsulated behind their owning framework packages.

```mermaid
flowchart TB
    APP["Application Code<br/>Imports only @kwivajs/*"]

    subgraph FRAMEWORK["@kwivajs/* Framework Packages"]
        CORE["core"]
        HTTP["http"]
        DATA["data"]
        AUTH["auth"]
        UI["ui"]
        OTHER["Other Framework Packages"]
    end

    subgraph ENGINES["Encapsulated Infrastructure Engines"]
        HTTP_ENGINE["HTTP Engine"]
        SQL_ENGINE["SQL Engine"]
        SESSION_ENGINE["Session Engine"]
        QUEUE_ENGINE["Queue Engine"]
        OTHER_ENGINE["Other Engines"]
    end

    APP --> FRAMEWORK
    FRAMEWORK --> ENGINES
```

### Package ownership and dependency boundaries

Kwiva follows explicit architectural boundaries:

1. Each infrastructure engine is owned by exactly one framework package.
2. Application code imports framework packages rather than infrastructure engines.
3. `@kwivajs/core` sits at the root of the framework package graph and has zero framework-package dependencies.
4. Framework packages depend only on packages below them in the dependency graph.
5. The framework package graph must remain acyclic.

### Designed for growing applications

- **A modular package ecosystem.** Each public package owns a defined application capability and exposes its own API.
- **Controlled dependencies.** The acyclic graph is enforced through automated architecture tests.
- **Explicit application conventions.** Application constructs follow consistent declaration and discovery rules.
- **Shared application context.** Framework capabilities work with common application and request context.
- **Automated architecture protection.** Checks cover engine ownership, dependency boundaries, public exports, source-size budgets, and folder conventions.

The result is a framework ecosystem with explicit ownership, controlled dependencies, and consistent application-facing APIs that stays predictable as applications and the framework evolve.

---

## Performance and benchmarking

Performance matters. Kwiva is built for Bun and designed with efficient application execution, controlled dependencies, and a performance-conscious architecture.

The repository includes a benchmark harness for evaluating framework performance.

### Benchmarking goals

Performance evaluation should cover the areas that matter to real applications:

- Application startup and initialization.
- HTTP request throughput.
- Request latency.
- Routing performance.
- Middleware overhead.
- Serialization and response handling.
- Typed client overhead.
- Database query execution.
- Concurrent request handling.
- Memory consumption.
- Background job throughput.
- Build and development startup times.

### Reproducible performance measurements

Benchmark results should be evaluated using clearly documented environments, workloads, configurations, and measurement methodology.

```bash
bun run bench
```

Benchmark reports should distinguish between:

- Framework overhead.
- Application implementation.
- Database and external service latency.
- Runtime and machine configuration.
- Warm-up and steady-state measurements.

Kwiva aims to make high-performance application development accessible without compromising developer productivity or application maintainability. See the repository's benchmark implementation and reports for current measurements.

---

## The Kwiva package ecosystem

Kwiva is distributed through independently published npm packages under the `@kwivajs/*` scope. The ecosystem is modular, allowing the framework to maintain clearly defined capabilities and public APIs.

### Core packages

| Package                                                      | Description                                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| [`@kwivajs/core`](packages/core/README.md)                   | Application foundation, bootstrap, configuration, context, logging, errors, cache, and key-value services |
| [`@kwivajs/http`](packages/http/README.md)                   | HTTP server, controllers, routing, middleware, contracts, WebSockets, and OpenAPI                         |
| [`@kwivajs/data`](packages/data/README.md)                   | Models, typed queries, migrations, seeders, factories, and Postgres search                                |
| [`@kwivajs/auth`](packages/auth/README.md)                   | Authentication, sessions, policies, authorization, and client hooks                                       |
| [`@kwivajs/client`](packages/client/README.md)               | Typed RPC client, data hooks, forms, and WebSocket hooks                                                  |
| [`@kwivajs/ui`](packages/ui/README.md)                       | File-based routing, pages, layouts, server rendering, hydration, and SEO                                  |
| [`@kwivajs/events`](packages/events/README.md)               | Events, listeners, subscribers, outbox, and event testing utilities                                       |
| [`@kwivajs/jobs`](packages/jobs/README.md)                   | Queues, jobs, chains, batches, retries, workers, and scheduling                                           |
| [`@kwivajs/workflows`](packages/workflows/README.md)         | Durable and resumable workflows                                                                           |
| [`@kwivajs/mail`](packages/mail/README.md)                   | Mailables, transports, email rendering, and attachments                                                   |
| [`@kwivajs/storage`](packages/storage/README.md)             | File storage, disks, and cloud storage integrations                                                       |
| [`@kwivajs/notifications`](packages/notifications/README.md) | Multi-channel application notifications                                                                   |
| [`@kwivajs/mcp`](packages/mcp/README.md)                     | MCP tools and application integrations                                                                    |
| [`@kwivajs/audit`](packages/audit/README.md)                 | Audit events, redaction, hash chaining, and retention                                                     |
| [`@kwivajs/i18n`](packages/i18n/README.md)                   | Internationalization, translations, locale catalogs, and pluralization                                    |
| [`@kwivajs/image`](packages/image/README.md)                 | Image processing, conversions, and storage integration                                                    |
| [`@kwivajs/testing`](packages/testing/README.md)             | Application testing, in-process clients, and database lifecycle                                           |
| [`@kwivajs/cli`](packages/cli/README.md)                     | Application scaffolding, development, builds, tests, migrations, and generators                           |

### Additional packages

| Package                                                    | Description                                                     | Maturity         |
| ---------------------------------------------------------- | --------------------------------------------------------------- | ---------------- |
| [`@kwivajs/panel`](packages/panel/README.md)               | Back-office panels, dashboards, actions, and operations screens | 0.x              |
| [`@kwivajs/ui-kit`](packages/ui-kit/README.md)             | UI components, design tokens, icons, view engines, and charts   | 0.x              |
| [`@kwivajs/jobs-pg-boss`](packages/jobs-pg-boss/README.md) | Optional Postgres-backed queue integration                      | Optional adapter |
| [`@kwivajs/mail-resend`](packages/mail-resend/README.md)   | Optional mail transport adapter                                 | Optional adapter |

Framework packages release together at `1.0.0`; optional adapters remain on `0.x` until their individual maturity reviews.

For detailed installation instructions and package-specific APIs, see the corresponding package README.

---

## Documentation

The official Kwiva documentation is available at:

**[https://kwiva.js.org](https://kwiva.js.org)**

The repository also contains the complete documentation source under `docs/`.

### Start here

| Guide                                                               | Description                                   |
| ------------------------------------------------------------------- | --------------------------------------------- |
| [Executive Summary](docs/framework/01-executive-summary.md)         | Introduction to Kwiva                         |
| [Architecture Overview](docs/framework/03-architecture-overview.md) | Application architecture and package topology |
| [Project Structure](docs/framework/project-structure.md)            | Application organization and conventions      |

### Build applications

| Guide                                                   | Description                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| [Feature Catalog](docs/framework/07-feature-catalog.md) | Application declarations and their signatures                       |
| [Database](docs/framework/10-database.md)               | Models, queries, migrations, and seeding                            |
| [Server](docs/framework/11-server.md)                   | HTTP lifecycle, routing, middleware, authentication, and API design |
| [UI](docs/framework/12-ui.md)                           | Pages, layouts, and rendering                                       |
| [Client](docs/framework/09-client.md)                   | Typed client and data hooks                                         |
| [Workflows](docs/framework/13-workflows.md)             | Durable and resumable workflows                                     |
| [Notifications](docs/framework/14-notifications.md)     | Notification channels and testing                                   |
| [Internationalization](docs/framework/15-i18n.md)       | Localization, catalogs, and pluralization                           |
| [Authentication](docs/auth.md)                          | Authentication and authorization                                    |

### Operate and reference

| Guide                                                          | Description                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------- |
| [Deployment](docs/framework/deployment.md)                     | Deployment, environment configuration, health, and shutdown |
| [CLI Reference](docs/framework/cli-reference.md)               | CLI commands and usage                                      |
| [Dependency Injection](docs/framework/dependency-injection.md) | Application services, overrides, and request resolvers      |
| [API Reference](docs/framework/api-reference.md)               | Factory declarations and public exports                     |
| [Migration Guide](docs/framework/migration-guide.md)           | Upgrade guidance and breaking changes                       |
| [Package Map](docs/framework/06-package-map.md)                | Framework package responsibilities and public surfaces      |
| [Architecture Decisions](docs/framework/adr/)                  | Technical decisions and architectural rationale             |

---

## Example application

Explore the Kwiva reference application:

**[`examples/helpdesk-app`](examples/helpdesk-app)**

The helpdesk application demonstrates how to build a feature-rich application using Kwiva's integrated capabilities. It includes:

- Multi-tenancy.
- Server-rendered pages.
- Authorization policies.
- Events and listeners.
- Background jobs.
- Mail.
- Storage.
- Search.
- MCP integration.
- Durable workflows.
- Feature modules.

It exercises all 22 `@kwivajs/*` packages and provides a practical reference for application structure, feature organization, and framework usage.

---

## Development and contribution

Kwiva is developed as a Bun workspace.

Clone the repository and install dependencies:

```bash
bun install
```

### Common commands

```bash
bun run ci
bun run build
bun run test
bun run typecheck
bun run lint
bun run verify:pack
bun run verify:scaffold
bun run bench
```

Run an individual workspace operation:

```bash
bun run workspace <build|test|typecheck|lint>
```

### Architecture and quality gates

The framework includes automated checks that protect its architecture and development standards.

```bash
bun test test/functionality/ --path-ignore-patterns="archive"
```

| Gate                        | Responsibility                                               |
| --------------------------- | ------------------------------------------------------------ |
| `engine-imports.test.ts`    | Enforces infrastructure ownership boundaries                 |
| `graph.test.ts`             | Enforces an acyclic package graph and dependency constraints |
| `barrel-surface.test.ts`    | Protects public package exports                              |
| `size-budget.test.ts`       | Enforces source-size budgets                                 |
| `folder-convention.test.ts` | Enforces application folder conventions                      |

### Contributing guidelines

Before contributing, review:

- [`AGENTS.md`](AGENTS.md) — contributor and agent conventions.
- [`docs/engineering-coding-standard.md`](docs/engineering-coding-standard.md) — engineering standards.

Contributions should preserve the framework's core principles:

1. Application code imports only `@kwivajs/*` packages.
2. Infrastructure ownership boundaries remain enforced.
3. Application-facing constructs use the `defineX` declaration convention.
4. The framework package graph remains acyclic.
5. Public API changes include an appropriate changeset.
6. Tests and CI checks pass.

Report bugs, suggest improvements, and submit contributions through [GitHub Issues](https://github.com/KwivaJS/kwiva/issues).

---

## Versioning and releases

Kwiva uses Changesets for version management and package releases.

Public packages are published independently under the `@kwivajs/*` npm scope.

Changes to public package APIs should include an appropriate changeset. Internal workspace dependencies use `workspace:*` and are rewritten to real versions during publishing.

Framework packages currently release together at `1.0.0`, while optional adapters remain on `0.x` until their respective maturity reviews.

---

## Community and support

Kwiva is an evolving framework ecosystem. Feedback, bug reports, documentation improvements, and contributions help make it better.

| Resource                           | Link                                                           |
| ---------------------------------- | -------------------------------------------------------------- |
| Official website and documentation | [kwiva.js.org](https://kwiva.js.org)                           |
| GitHub repository                  | [KwivaJS/kwiva](https://github.com/KwivaJS/kwiva)              |
| Issues and feature requests        | [GitHub Issues](https://github.com/KwivaJS/kwiva/issues)       |
| Framework specification            | [Framework Specification](docs/framework/README.md)            |
| Example application                | [Helpdesk Application](examples/helpdesk-app)                  |
| NPM packages                       | [@kwivajs on npm](https://www.npmjs.com/package/@kwivajs/core) |

If Kwiva helps you build better applications, consider starring the repository, sharing feedback, contributing improvements, or helping expand the ecosystem.

---

## License

**Licensing status: not yet declared.**

At the time of writing, the repository does not contain a `LICENSE` file, and the package manifests do not declare a `license` field.

Until a license is explicitly added, default copyright applies. For licensing clarification, please open an issue at [github.com/KwivaJS/kwiva](https://github.com/KwivaJS/kwiva/issues).

---

<p align="center">
  <strong>Kwiva</strong>
  <br />
  Build more. Wire less. Ship faster.
  <br />
  <a href="https://kwiva.js.org">Get started with Kwiva</a>
</p>
