# Middleware engine

> Designed from first principles. Current state: a flat pre-pass loop compiled
> into Elysia's `beforeHandle` (`packages/http/src/pipeline/before-handle.ts`).

## 1. What middleware must do

- Observe or mutate the request context before the handler.
- Short-circuit (return a Response) without running the rest.
- Be ordered predictably across global, group, route, and plugin scopes.
- Be composable into named groups.
- Be cheap: no allocations per middleware per request.
- Be debuggable: the effective chain for a route is inspectable.
- Handle errors predictably.

## 2. The central design choice: onion vs pre-pass

**Onion (Koa/Express/Hono):**

```ts
const mw = async (ctx, next) => {
  // before
  await next();
  // after
};
```

Pros: one primitive covers before and after logic.
Cons: "after" code runs in reverse order with subtle interactions; a middleware
that forgets `await` silently breaks the chain; short-circuit and error
semantics depend on return values; debugging a stack of closures is hard.

**Pre-pass (current Kwiva contract):**

```ts
const mw = defineMiddleware(async (ctx, next) => {
  // before only
  if (something) return ctx.json({...}, { status: 401 }); // short-circuit
  await next(); // continue
});
```

Post-processing belongs to the explicit `afterHandle` phase.

**Decision: keep the pre-pass model, but make `next()` optional and the
contract total.** Reasons:

1. Predictability: the pre-pass runs top-to-bottom, always.
2. The handler's response is shaped by one place (the shaper), not by a stack.
3. After-hooks get an explicit, typed phase with the final response.
4. Error handling is one boundary, not a per-frame try/catch.

The onion's expressive power is recovered by two explicit phases instead of
implicit stack unwinding.

## 3. Execution model

Per route, at compile time:

```ts
type CompiledChain = readonly MiddlewareStep[];

interface MiddlewareStep {
  name: string; // for route:list and errors
  run(ctx: HttpContext, next: Next): unknown;
}
```

At request time:

```ts
function runChain(chain: CompiledChain, ctx: HttpContext): unknown {
  let i = 0;
  const next = (): unknown => {
    while (i < chain.length) {
      const step = chain[i++]!;
      const result = step.run(ctx, next);
      if (result !== CONTINUE) return result; // Response or thrown
    }
    return HANDLER;
  };
  return next();
}
```

This allocates **one `next` closure per request**, not one per middleware. The
current implementation allocates a fresh `next` per middleware
(`before-handle.ts:80-88`), which is measurable in the benchmark.

Alternative with zero closure: an index passed explicitly:

```ts
function run(chain, index, ctx): unknown {
  if (index === chain.length) return HANDLER;
  return chain[index].run(ctx, () => run(chain, index + 1, ctx));
}
```

still allocates the arrow per step. The loop with a shared `next` is the best
of both and is what the design adopts.

## 4. Scopes and ordering

Effective order (documented and tested):

1. **Server-level middleware** (installed by plugins: CORS, request id,
   security headers, rate limit) — only when configured.
2. **Controller/group middleware**, outermost group first.
3. **Route middleware**, declaration order.
4. **Macro-expanded middleware**, appended at boot (documented as last).

Within a scope, declaration order wins. Deduplication is by middleware
identity (same definition registered twice runs twice only if explicitly
requested; the default is once per route).

Named groups are resolved at compile time; an unknown name is a boot error,
not a request error.

## 5. Context extension

A middleware may extend the context:

```ts
const auth = defineMiddleware(async (ctx, next) => {
  const session = await readSession(ctx.request);
  ctx.session = session; // typed extension
  await next();
});
```

The type system carries extensions through `next` into the route handler only
if the middleware is statically listed on the route. Dynamic/global middleware
cannot narrow the handler's context type (a documented limitation); it can
still write to the typed store.

## 6. Short-circuit and errors

- Returning a `Response` (or any non-CONTINUE value the shaper accepts) stops
  the chain; after-hooks still run? **Decision: no.** A short-circuit is a
  final response; only the header merge runs. This matches "middleware
  returned a response" semantics and avoids surprising after-hooks on a
  response the handler never produced.
- Throwing normalizes through the error boundary; middleware may throw
  `KwivaError` or any error.
- A middleware that neither calls `next()` nor returns is a programming error:
  the framework throws an internal error naming the middleware (current
  behavior is preserved and improved with the name).
- Error middleware is a separate phase: `onError` hooks run in reverse
  registration order, may return a replacement Response, and are always
  followed by the final error contract if they don't.

## 7. Precomputation

At boot, for each route:

1. Resolve string refs to middleware objects.
2. Expand macros.
3. Concatenate scopes in the order above.
4. Deduplicate.
5. Freeze into a `CompiledChain` with names.

Result: the request path never concatenates arrays, never resolves names,
never allocates per-middleware.

## 8. Debuggability

- `kwiva route:list --middleware` prints the effective chain per route.
- Errors include the middleware name and route id.
- A development-only header (`x-kwiva-trace`) records phase timings into the
  response headers or logs, off by default.

## 9. What this design rejects

- **Onion-only middleware** as the sole primitive (kept as two explicit phases).
- **Post-`next` logic inside middleware**: belongs in after-hooks.
- **Global mutable middleware registry**: scopes are compiled per route.
- **Stringly-typed middleware refs resolved per request**: resolved at boot.
- **Per-middleware closures per request**: one `next` per request.
- **Implicit dedupe by function identity across scopes**: explicit and
  documented.

## 10. Performance budget

For three no-op middleware, the added cost over a bare route should be
≤ 10% of total request time (measured). The chain runner itself should be
allocation-free apart from the single `next` closure; this is verified by a
micro-benchmark.

## 11. Open questions

- **Q-M1.** Should middleware be able to replace the handler (not just short-circuit)?
- **Q-M2.** Should after-hooks be able to modify the response? (Current design says observe-only; a mutable response phase may be justified.)
- **Q-M3.** Do we need per-middleware `timeout` / `when` conditions in v1?
