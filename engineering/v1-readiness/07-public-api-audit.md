# 07 — Public API audit: which factories earn their keep

**Spec baseline:** [`ADR-0009`](../../docs/framework/adr/ADR-0009-definex-surface-covenant.md),
[`docs/engineering-coding-standard.md` rules 5–8](../../docs/engineering-coding-standard.md),
[`test/functionality/definex-surface.test.ts`](../../test/functionality/definex-surface.test.ts)

## The current contract

`PUBLIC_DEFINE_FACTORIES` is an exact allowlist of 23 names
(`definex-surface.test.ts:9-33`) checked against the resolved barrel snapshot:
`defineApp`, `defineCommand`, `defineConfig`, `defineContract`, `defineController`,
`defineEvent`, `defineFactory`, `defineGate`, `defineIsland`, `defineJob`,
`defineListener`, `defineMail`, `defineMcpTool`, `defineMiddleware`,
`defineMigration`, `defineModel`, `definePage`, `definePolicy`, `defineRoute`,
`defineSeeder`, `defineService`, `defineSubscriber`, `defineTask`.

Six adapter-shaped factories are explicitly forbidden: `defineBetterAuth`,
`defineMailTransport`, `definePgBossQueue`, `defineRedisStore`,
`defineResendTransport`, `defineSmtpTransport` (`:35-42`). That is correct:
provider adapters are config-selected, not app-facing constructs (rule 6).

## Audit by factory

| Factory                                                                                      | Verdict                  | Rationale                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineApp`                                                                                  | **Refine**               | Returns a plain additive record; opaque unit interfaces (`define-app.ts:18-35`) give no compile-time feedback about discovered units. R-09                                                                                                   |
| `defineConfig`                                                                               | **Rename consideration** | It is a passthrough over configuration — rule 6 says `configureX`. But it is a published, documented vocabulary word across spec and examples; changing it is a breaking change. Keep for v1, document the exception, revisit post-v1 (R-20) |
| `defineRoute`                                                                                | **Keep**                 | Reusable route options object returned as-is (`define-route.ts:18-27`); genuinely app-facing and typed                                                                                                                                       |
| `defineController`                                                                           | **Keep**                 | Builder DSL + route ids + discovery; the central HTTP construct                                                                                                                                                                              |
| `defineMiddleware`                                                                           | **Keep**                 | Tiny wrapper with `preflight` flag (`define-middleware.ts:24-26`) — just enough metadata to earn a factory                                                                                                                                   |
| `defineModel`                                                                                | **Keep**                 | Compiles field DSL → frozen IR, binds name, returns class (`define-model.ts:40-102`); high value                                                                                                                                             |
| `defineService`                                                                              | **Keep, document**       | `{ create(context) }` factory (`:46-52`); value comes from WeakMap name binding + `loadService`. Needs the `ctx.services` misconception fixed (R-09)                                                                                         |
| `defineMigration`, `defineSeeder`, `defineFactory`                                           | **Keep**                 | Data artifacts with generators; DoD satisfied                                                                                                                                                                                                |
| `defineJob`, `defineTask`, `defineEvent`, `defineListener`, `defineSubscriber`, `defineMail` | **Keep**                 | All discovered/boot units with `make:*` generators                                                                                                                                                                                           |
| `definePolicy`, `defineGate`                                                                 | **Keep**                 | Authorization constructs with explicit runtime semantics                                                                                                                                                                                     |
| `definePage`, `defineIsland`                                                                 | **Keep**                 | SSR/page constructs; browser-safe boundaries respected                                                                                                                                                                                       |
| `defineMcpTool`                                                                              | **Keep**                 | MCP is a first-class app-facing construct (`ADR-0021`)                                                                                                                                                                                       |
| `defineContract`                                                                             | **Keep, clarify**        | Plain imported module, not a discovered unit (plan decision 12.13). Docs must say so                                                                                                                                                         |
| `defineCommand`                                                                              | **Keep**                 | CLI app commands with signature parsing and discovery (R4)                                                                                                                                                                                   |

## Problems

1. **No factory-level documentation of arguments/returns.** The feature catalog
   lists constructs and signatures, but the 23 factories are spread across
   packages with no single API reference `index`. A generated API reference from
   the barrel snapshot would be cheap and high value (R-09).
2. **`make:*` DoD is met but templates are thin.** 19 kinds plus `make:crud`;
   templates contain `// methods`, `// work` placeholders and a tautological
   generated test (`make/run.ts:92-96`). R-10.
3. **Opaque seams leak into app types.** `AppDefinition` unit fields are empty
   interfaces, so `defineApp({ models: [...] })` accepts anything. This is a
   type-safety hole, not just a doc issue (R-08/R-09).
4. **Factory count as a goal.** The exact-match test is good for drift, but it
   can tempt contributors to add factories to satisfy the list. Publish the
   rule: a factory needs (a) app-facing declaration, (b) runtime semantics,
   (c) a `make:*` generator, (d) a default folder — otherwise use a plain type
   or `configureX`.

## Recommendation R-09 (summary; full record in 19)

**Priority:** P1. **Breaking:** only if `defineConfig` is renamed — recommend
**no** rename before v1. **Acceptance:** published standard + generated API
index + typed `AppDefinition` seams + `ctx.services` guidance fixed.

## Cross-references

- [08-typescript-type-system.md](08-typescript-type-system.md)
- [20-breaking-api-recommendations.md](20-breaking-api-recommendations.md)
