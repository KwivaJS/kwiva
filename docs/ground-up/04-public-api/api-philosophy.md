# API philosophy

> What Kwiva's public API should feel like, and the rules that keep it small.

## 1. The surface is a product

Every exported symbol is a promise. The current framework exports ~30 entry
points and hundreds of symbols with no tier distinction
(`01-current-state/api-analysis.md`). The greenfield API is organized in three
tiers:

| Tier           | Where                                    | Promise                                            |
| -------------- | ---------------------------------------- | -------------------------------------------------- |
| **App-facing** | package root                             | stable, documented, generated stubs, tested        |
| **Advanced**   | explicit subpath (`/kernel`, `/testing`) | stable but low-level; may change in minor versions |
| **Internal**   | not exported                             | no promise                                         |

Rule: if it is not needed to build an application, it does not belong in the
root barrel.

## 2. Principles

1. **One obvious way.** For each task there is one documented construct. If two
   exist, one is deprecated or removed before v1.
2. **Definitions are data.** `defineX` returns an inspectable plain record; it
   never performs IO or starts a process.
3. **Explicit imports.** No auto-imports, no global registration, no decorators.
4. **Convention for the common case, explicit registration for the exception.**
   Discovery handles the default folder; `defineApp({ ... })` handles anything
   outside it.
5. **Types are part of the API.** If the type does not flow, the API is not done.
6. **Errors teach.** Messages name the file, the construct, the expected shape,
   and the fix.
7. **No engine types.** Public signatures use Kwiva types only.
8. **Pre-1.0 compatibility is not a goal.** Better APIs replace worse ones.
9. **Fewer, stronger constructs.** A factory is added only when it represents an
   app-facing concept with a `make:` generator.
10. **Progressive disclosure.** A beginner sees `defineApp` and `api.get`; an
    expert can reach modules, providers and plugins through explicit imports.

## 3. Shape of the API

```ts
// 1. Definition
export const PostController = defineController({
  prefix: "/posts",
  routes: (api) => {
    api.get("/:id", {
      name: "posts.show",
      input: { params: PostParams },
      output: PostResource,
      handler: ({ input, params }) => loadService(PostService).show(params.id),
    });
  },
});

// 2. Composition
export default defineApp({
  name: "blog",
  modules: [ContentModule],
});

// 3. Configuration sections are plain files, not factories
// src/config/server.ts
export default defineConfig({ port: 3000 });
```

Three verbs: **define** a construct, **compose** it in an app/module, **configure**
through a section.

## 4. Naming

| Thing                    | Convention                                      |
| ------------------------ | ----------------------------------------------- |
| App-facing definition    | `defineX` returning `XDefinition`               |
| Discovered unit constant | PascalCase, name is identity (`PostController`) |
| Middleware constant      | ends with `Middleware`                          |
| Config section           | `src/config/<section>.ts` default export        |
| Type                     | `XDefinition`, `XInput`, `XOutput`, `XOptions`  |
| Context helper           | verb (`json`, `redirect`, `waitUntil`)          |
| Provider                 | PascalCase token (`Database`, `Mailer`)         |

## 5. What gets a factory (and what does not)

Gets a factory: application, module, provider, service, controller, middleware,
contract, route, model, migration, seeder, factory, policy, gate, job, task,
event, listener, subscriber, mail, MCP tool, page, island, workflow.

Does not get a factory: configuration sections, layouts, providers adapters,
React components, the client singleton, testing harness functions.

Reason: a factory marks a **unit the framework discovers and composes**, not
every function.

## 6. Evaluating an API

Every proposed construct is scored on: boilerplate, naming, argument shape,
generic inference, autocomplete, composition, discoverability, runtime overhead,
debuggability, extensibility. The evaluation is recorded in the per-API
documents that follow.

## 7. Versioning policy

- Pre-1.0: breaking changes allowed in any release; deprecation is a courtesy.
- Post-1.0: semver; deprecated APIs keep working for one minor cycle.
- Engine swaps are not breaking changes if the seal holds.

## 8. Anti-patterns explicitly rejected

- Facades and service locators.
- Decorators and metadata reflection.
- String tokens for services.
- `any` in public signatures.
- Engine instances in public types.
- Factories with side effects.
- Global mutable singletons.
- Multi-purpose context objects.
