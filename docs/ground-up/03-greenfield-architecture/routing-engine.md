# Routing engine

> Designed from first principles. Current state: routing is entirely delegated
> to Elysia (`packages/http/src/routing/` only generates URLs).

## 1. Requirements

- Static, dynamic (`:param`), wildcard, and optional segments.
- Per-method dispatch with correct 404 (no path) vs 405 (path, wrong method).
- Route groups, prefixes, nesting, and mounting.
- Typed params derived from the path string (`/:post/comments/:id` →
  `{ post: string; id: string }`).
- Registration-time compilation; no work at request time beyond matching.
- Deterministic precedence, documented and tested.
- Metadata per route (id, name, middleware, schema, contract) carried to the
  manifest for OpenAPI, reverse routing, and `route:list`.
- Fast path for static routes: no parameter allocation, ideally no branch on
  dynamic logic.

## 2. Candidate algorithms

| Structure                                | Match cost                       | Registration | Memory        | Weakness                              |
| ---------------------------------------- | -------------------------------- | ------------ | ------------- | ------------------------------------- |
| Linear array of patterns                 | O(routes)                        | O(1)         | small         | unacceptable at hundreds of routes    |
| Regex per route (compiled)               | O(routes) regex attempts         | O(routes)    | regex objects | ordering-dependent, slow fallback     |
| Big regex per method (Hono RegExpRouter) | a few regex execs                | high compile | large regexes | pattern limits, hard to debug         |
| Radix / prefix tree                      | O(path segments)                 | O(segments)  | nodes         | param vs static precedence needs care |
| Trie with static map at each node        | O(segments), O(1) static lookup  | O(segments)  | nodes + maps  | slightly more memory                  |
| Flat static Map + trie for dynamic       | O(1) static, O(segments) dynamic | O(1)         | map + trie    | two structures to keep consistent     |
| Compiled switch/array (JIT-like)         | near O(1) for common             | high compile | code size     | V8/JSC code bloat, hard to inspect    |

**Decision: a per-method radix tree whose nodes hold a static segment map,
plus an optional top-level static Map for the common case.** This combines the
best properties without a regex engine or code generation:

- static route: `staticMap.get(method + path)` → O(1), no params object;
- dynamic route: walk segments through the radix tree, collecting params;
- wildcard: a terminal `*` node;
- precedence: static > param > wildcard at each node, so `/users/me` always
  beats `/users/:id`, independent of registration order.

## 3. Data structures

```ts
interface RouteNode {
  staticChildren: Map<string, RouteNode>;
  paramChild?: { name: string; node: RouteNode };
  wildcardChild?: RouteNode;
  handlers: Map<string, CompiledRoute>; // method -> route (terminal)
}

interface Router {
  root: RouteNode;
  staticByMethod: Map<string, CompiledRoute>; // "GET\0/users/me"
  routes: CompiledRoute[]; // manifest order
}
```

`CompiledRoute` is immutable after compile:

```ts
interface CompiledRoute {
  id: string;
  name?: string;
  method: HttpMethod | "WS";
  path: string;
  segments: readonly Segment[];
  paramNames: readonly string[];
  schemaParts?: CompiledInput; // split sections
  chain: CompiledMiddleware; // pre-pass
  after: readonly AfterHook[];
  handler: RouteHandler<unknown, unknown>;
  meta: RouteMeta;
}
```

## 4. Matching algorithm

```
match(method, pathname):
  if staticByMethod.has(method + "\0" + pathname) return that route (no params)
  segments = pathname.split("/")            // only for non-static
  node = root; params = undefined
  for each segment:
    if node.staticChildren.has(segment): node = child; continue
    if node.paramChild: params ??= {}; params[node.paramChild.name] = decode(segment); node = child; continue
    if node.wildcardChild: params.wildcard = rest.join("/"); return handler
    return miss
  route = node.handlers.get(method)
  if route: return { route, params ?? EMPTY }
  if node has any handler: return METHOD_NOT_ALLOWED (allowed list)
  return NOT_FOUND
```

Notes:

- Decoding happens per param, not per segment.
- `params` is allocated only when a dynamic segment matches.
- A preallocated frozen empty params object is shared for static routes.
- Trailing slash policy is explicit (normalize at registration and match).

## 5. Compilation

`compile(routeTable)` runs once at application init:

1. Normalize paths (join prefixes, collapse slashes, trailing-slash policy).
2. Detect duplicates: same method + normalized path → configuration error with
   both route ids.
3. Insert into the tree; populate static map when the path has no params.
4. Build the allowed-methods set for 405 responses at each terminal node.
5. Freeze the tree and emit the manifest.

Registration is O(total segments); matching is O(path segments) worst case.

## 6. Groups, prefixes, mounting

Groups are registration-time sugar:

```ts
routes.group("/api", { middleware: [auth] }, (api) => {
  api.get("/users/:id", handler);
});
```

The group compiles to a prefix join and middleware concatenation at
registration; it is not a runtime nesting level. Sub-app mounting merges route
tables before compile, with collision detection.

## 7. Metadata and manifest

Every route produces a `ManifestEntry`: id, name, method, path, params,
middleware names, contract summary, docs. The manifest drives:

- OpenAPI generation (no runtime introspection),
- reverse routing (`routeUrl("posts.show", { id })`),
- `kwiva route:list`,
- type generation for the client.

## 8. Edge cases to specify and test

- static vs param vs wildcard precedence at the same depth;
- optional params (`/:id?`) and their effect on segment count;
- encoded slashes (`%2F`) must not split segments;
- empty segments from `//`;
- method override (if supported) and HEAD → GET fallback;
- WebSocket routes sharing a path with HTTP methods;
- duplicate route ids and duplicate method+path;
- very long paths and unicode segments;
- case sensitivity (chosen: case-sensitive path, case-insensitive method).

## 9. Micro-benchmark plan

Independent of the full framework benchmark:

- 100 static routes, match first/last;
- 100 dynamic routes with 1–3 params;
- mixed table with static shadowing a param;
- compare against Hono 5 routers (RegExp, Trie, Smart) and H3's rou3 on the
  same route table.

Metrics: ops/sec, ns/op, allocations (Bun's heap stats), and p99 across a
fixed workload. Acceptance: static match within 1.2× of a plain Map lookup;
dynamic within 1.5× of rou3.

## 10. Open questions

- **Q-R1.** Optional parameters: support in v1 or defer?
- **Q-R2.** Host-based routing (subdomains/tenants): v1 or later?
- **Q-R3.** Should the tree be generated at build time into a serialized manifest
  (Nitro-style) or assembled at startup from definitions? (Startup is simpler;
  build-time is faster cold start.)
