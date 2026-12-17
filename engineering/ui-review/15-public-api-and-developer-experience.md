# 15 — Public API and Developer Experience

## 1. Per-API review

Legend: name / responsibility / complexity / predictability / types / leakage /
consistency / composability / testability / safety / longevity.

| API                                                              | Verdict                                                                                                                                     |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `definePage`                                                     | Intuitive, frozen static definition, good generics at the authoring site. Search and loader types do not flow to codegen. Long-term keeper. |
| `defineIsland`                                                   | Clear, small. Conflicts with the app-root hydration model; keep as opt-in.                                                                  |
| `renderPage`                                                     | **Deprecated duplicate** of `renderRoute`; should be removed at the next major.                                                             |
| `renderRoute`                                                    | The real entry; options object is coherent. `RenderRouteOptions` leaks `RouteTree`/`DiscoveredPage` (internal concepts) as required inputs. |
| `renderDocument`                                                 | Low-level string composition; useful but trusts its `head` string.                                                                          |
| `renderHead`                                                     | Fine, but takes `ReturnType<typeof resolveHead>` instead of `PageHead`.                                                                     |
| `renderErrorPage`                                                | Fine, standalone.                                                                                                                           |
| `renderNotFound`                                                 | Fine, but a third 404 representation.                                                                                                       |
| `streamPage`                                                     | Fine shape; error contract incomplete.                                                                                                      |
| `pageTree` / `pageDescriptors`                                   | Internal adapters exposed publicly; server fallback concept. Could be internal.                                                             |
| `matchRoute` / `matchPattern` / `matchSegments` / `compileRoute` | Good primitives, one implementation. `matchPattern` is documented deprecated.                                                               |
| `redirect` / `notFound` / `badRequest`                           | Good names, never-returning signatures. Middleware handling is broken.                                                                      |
| `assetUrl` / `assetTags` / `parseAssetManifest`                  | Clear; manifest shape is minimal.                                                                                                           |
| `Link`                                                           | Good anchor semantics; typed `to`; hash bug; no active/pending state.                                                                       |
| `useNavigate`                                                    | Good. `to` typing depends on codegen augmentation.                                                                                          |
| `useLocation` / `useParams` / `useMatch`                         | Fine; `useMatch` takes a raw pattern.                                                                                                       |
| `useSearch`                                                      | Name clear; behavior diverges from the server on invalid search.                                                                            |
| `useNavigation`                                                  | Misleading state after finish.                                                                                                              |
| `useBlocker`                                                     | Good concept; not honored on popstate; identity churn.                                                                                      |
| `createVisit`                                                    | Powerful low-level API; the runtime type `VisitRuntime` is large and internal-ish.                                                          |
| `createRouterTimeline`                                           | Devtools log, justified as a small read-only utility.                                                                                       |
| `prefetchRoute`                                                  | Clear, but unwired and executes loaders. Name collides with `@kwivajs/client`'s.                                                            |
| `hydrateIslands` / `disposeIslands`                              | Clear; incompatible with root hydration as used.                                                                                            |
| `renderIsland`                                                   | Clear; duplicates props.                                                                                                                    |
| `serializeSeed`                                                  | Clear; no size limit; seed shape is implicit.                                                                                               |
| `hydrateApp`                                                     | The main browser entry; options are reasonable. Throws on 404 as analyzed.                                                                  |
| Route cache helpers                                              | Fine but global singleton, unbounded, and name-colliding with HTTP cache invalidation.                                                      |

## 2. Cross-cutting DX issues

- **Two `prefetchRoute` and two `invalidateRoute` symbols** in different packages
  (`@kwivajs/ui`, `@kwivajs/client`, `@kwivajs/http`). Autocomplete cannot tell them
  apart.
- **Generated types are split** across `route-tree.gen.ts` and
  `routes.gen.ts`, both augmenting different packages.
- **Error messages**: route duplicate errors are good; "no page matches" is
  good; missing param leaves a literal `:id`; invalid search is opaque.
- **Autocomplete**: `Link to` works once `routes.gen.ts` is included. Search
  params are not typed.
- **Editor types**: `Page<TProps, TSearch>` erases at discovery, so `usePage()`
  props are `Record<string, unknown>` unless the app casts.
- **Example application**: the todo app demonstrates pages, layouts, auth,
  typed navigation and client tests; it does not demonstrate islands,
  prefetch, blockers or streaming.

## 3. Proposed DX shape (summary; full API in report 21)

```tsx
// one definition, typed end-to-end
export const postPage = definePage({
  validateSearch: v.object({ page: v.optional(v.number(), 1) }),
  beforeLoad: ({ search, ctx }) => { /* search is parsed here */ },
  load: async ({ params, search, ctx, signal }) => ({ ... }),
  render: ({ post }) => <PostView post={post} />,
  head: ({ post }) => ({ title: post.title }),
  errorComponent: (error, reset) => <RouteError error={error} reset={reset} />,
  pendingComponent: () => <PostSkeleton />,
});
```

```tsx
<Link
  to="/posts/:id"
  params={{ id: post.id }}
  search={{ page: 2 }}
  prefetch="intent"
/>
```

```ts
const navigate = useNavigate();
await navigate("/posts/:id", { params: { id }, replace: true });
```

Goals: one route register, params and search both typed, loader output inferred, no React types in app-facing signatures, one cache-invalidation name per layer.

## 4. Findings

High: dead/deprecated APIs still public (`renderPage`, `preload`), colliding names.
Medium: erased generics, split generated types, opaque errors.
Low: `pageTree`/`pageDescriptors` could be internal.
