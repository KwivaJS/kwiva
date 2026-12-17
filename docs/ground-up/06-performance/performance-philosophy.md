# Performance philosophy

> Performance is an architectural property, not a late optimization pass.

## 1. Principles

1. **The request path is sacred.** Work that can be done at boot must not be done
   per request. This is the single biggest lever (Elysia, Fastify and Nitro all
   precompute).
2. **Allocations are the currency.** Throughput on Bun is dominated by object
   creation, closures and async-context entries, not by arithmetic.
3. **One pipeline.** Every extra dispatch layer multiplies cost (measured:
   Kwiva is 1.9–2.8× slower than bare Bun).
4. **Measure, never claim.** Numbers come from the harness with the environment
   recorded. Unverified hypotheses are labelled as such.
5. **Budgets per layer.** A regression in the router, context, middleware or
   validation is caught before it compounds.
6. **The common case is static and simple.** Static routes, small contexts and
   no-op middleware should be nearly free.
7. **Fast enough is a decision.** A feature that costs 5% of a request for real
   value is accepted; one that costs 5% for convenience is not.
8. **Maintainability wins ties.** A 2% gain that makes the engine unreadable is
   rejected.

## 2. What "fast" means for Kwiva

- Competitive with Hono/Elysia-class frameworks on plain HTTP (target
  ≤1.15–1.3× of bare Bun, see `performance-budgets.md`).
- Application features (modules, DI, controllers) add **zero** request-path
  overhead beyond the handler they compile to.
- Startup under ~300 ms for a substantial app in production build.
- Memory proportional to concurrent requests, not to route count.

## 3. What we will not do

- Rewrite Bun's HTTP layer.
- Chase micro-benchmarks that do not survive a realistic route table.
- Add caching that changes semantics.
- Use code generation that cannot be debugged.
- Claim framework-comparison numbers from different hardware.
