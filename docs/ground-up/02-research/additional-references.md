# Additional references (used only where a concrete question needed them)

> Versions verified locally where noted; architecture from documented design.

## Fastify (Node)

Relevant because it is the most architecturally disciplined Node framework.

- **Plugin encapsulation**: every plugin gets its own child instance; decorators and
  hooks registered inside a plugin are invisible to siblings unless wrapped with
  `fastify-plugin`. This is the clearest "scope by default" model in the JS ecosystem.
- **Schema compiler**: route schemas are compiled with Ajv once at registration, then
  used for validation and serialization (fast-json-stringify). Validation is not
  interpreted per request.
- **Router**: `find-my-way` uses a radix tree with static fast paths per method.
- **Lifecycle**: named hooks (`onRequest`, `preParsing`, `preValidation`, `preHandler`,
  `preSerialization`, `onError`, `onSend`, `onResponse`, `onTimeout`).
- **Encapsulation + decorators** replace a full DI container for most apps.

Takeaway for Kwiva: precompiled schemas and explicit hook phases are worth more than
runtime introspection; plugin scope semantics are a first-class design decision.

## H3 2.0.8 (verified local install)

The HTTP framework under Nitro.

- Fetch-native event object (`H3Event`) wrapping `Request` with a context.
- `rou3` router (radix-tree based) and precomposed middleware (`~dispatch`/`~composed`
  caches are visible in the type declarations).
- Middleware is `(event, next) => ...`; routes are `app.get(path, handler)`.
- Designed for portability across runtimes; on Bun it uses the Bun entry.

Takeaway: even a minimalist framework caches composed middleware and dispatch at
registration time. Kwiva should do the same.

## Koa

The onion model: `await next()` runs downstream, then the handler resumes. Elegant for
post-processing, but it makes short-circuiting and error semantics subtle. Kwiva
should keep a pre-pass model (post-pass behavior belongs in `afterHandle`) for
predictability, which is what its current middleware contract already does.

## Express

Linear middleware stack with mutable `req`/`res`. The lesson is mostly negative:
mutable request objects and magic string properties defeat type inference and
encapsulation. Keep Fetch objects immutable and put extensions in a typed context.

## tRPC

Type inference without codegen: the router's TypeScript type is the contract; the
client is a generic proxy over it. Trade-off: excellent DX inside TS, no OpenAPI
without adapters, and the type can become expensive. Kwiva's client currently gets
types from route contracts; tRPC shows the value and the limits of pure type-level
contracts.

## Drizzle ORM

SQL-shaped TypeScript DSL: the schema is code, the query builder mirrors SQL, and types
flow from the schema definition. It does not hide SQL. Lesson: developer trust comes
from obvious SQL, not from an opaque query layer. Kwiva should keep Kysely's explicit
compilation and add Eloquent-style ergonomics on top.

## Kysely

Typed query builder / compiler. Its architecture is exactly the right one for Kwiva's
data layer: a query AST is built, compiled to SQL by a dialect, executed by a driver.
The database interface is small and replaceable. Lesson: do not build a second SQL
compiler; extend the AST/compiler surface you already own.

## Effect

Typed effects, services, and layers: a dependency graph expressed as values with
resource management (`acquireRelease`) and scopes. Relevant to Kwiva's lifecycle and
DI design: layers are composable providers with explicit requirements and disposal.
The cost is a large runtime and a steep learning curve; Kwiva should borrow the
_layer/disposal_ concepts, not the full Effect runtime.

## Zod / Valibot

Standard Schema is the interoperability contract that lets Kwiva accept either without
owning a schema engine. Valibot is already the sealed engine inside `@kwivajs/http`.
Lesson: depend on the interface (`~standard`), not the library.
