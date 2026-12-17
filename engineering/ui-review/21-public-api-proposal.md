# 21 — Public API Proposal

The API below is the target surface. It preserves today's names where they are
good, removes dead entries at the next major, and adds typed search/load flow.
Items marked _(uncertain)_ need a decision during implementation.

## 1. Page definitions

```ts
import { definePage, redirect, notFound, badRequest } from "@kwivajs/ui";
import type { PageLoadContext } from "@kwivajs/ui";
import * as v from "valibot";

export const postPage = definePage({
  // Standard Schema; parsed BEFORE beforeLoad in the target pipeline.
  validateSearch: v.object({
    page: v.optional(v.number(), 1),
    q: v.optional(v.string()),
  }),
  // Page-local guard with full context.
  beforeLoad: async ({ ctx, params, search, signal }) => {
    if (ctx.session === null) redirect("/login");
    if (!ctx.can?.("posts.view")) notFound();
  },
  // Server-only loader (document and envelope both execute it).
  load: async ({ ctx, params, search, layoutData, signal }) => {
    const post = await ctx.context.services.PostsService.find(ctx, params.id);
    if (post === null) notFound();
    return { post };
  },
  render: ({ post }) => <PostView post={post} />,
  head: ({ post }) => ({ title: post.title, canonical: `/posts/${post.id}` }),
  errorComponent: (error, reset) => <RouteError error={error} reset={reset} />,
  pendingComponent: () => <PostSkeleton />,
  notFoundComponent: () => <NotFoundView />,
  pendingMs: 300,
  staleTime: 30_000,
  gcTime: 300_000,
  loaderDeps: ({ search }) => ({ q: search.q }),
});
```

Out-of-tree form is unchanged:

```ts
export const healthPage = definePage("/health", { render: () => <p>ok</p> });
```

## 2. Layouts

```tsx
// src/ui/layouts/root.tsx
import type { LayoutProps } from "@kwivajs/ui";
import { ClientProvider } from "@kwivajs/client";

export default function RootLayout({
  children,
  session,
  queryClient,
  queryState,
}: LayoutProps) {
  return (
    <ClientProvider
      client={queryClient as never}
      dehydratedState={queryState as never}
    >
      <html lang="en">
        <body>{children}</body>
      </html>
    </ClientProvider>
  );
}
```

```tsx
// src/ui/layouts/admin/users.tsx
export const load = async (ctx: HttpContext) => ({
  tenant: await tenantOf(ctx),
});
export const head = ({ data }: LayoutHeadContext) => ({
  title: `Users · ${data.tenant}`,
});
export default function UsersLayout({ children, data }: LayoutProps) {
  return <UsersShell tenant={data?.tenant as string}>{children}</UsersShell>;
}
```

Association is by route hierarchy (a layout mirroring `admin/users` covers
`/admin/users/**` including dynamic children), resolved once per request.

## 3. Middleware

```ts
// inline
definePage({ middleware: [requireAuth, can("posts.update")], ... });
// named refs resolved at boot
definePage({ middleware: ["auth", "admin"], ... });
```

Middleware is the `@kwivajs/http` `Middleware` contract; it may short-circuit
with a `Response` and may throw `redirect()`/`notFound()` (mapped).

## 4. Navigation hooks

```ts
const navigate = useNavigate();
await navigate("/posts/:id", {
  params: { id },
  search: { page: 2 },
  replace: true,
});

const { url, pathname, search } = useLocation();
const params = useParams<"/posts/:id">(); // typed from register
const search = useSearch<"/posts/:id">(); // typed, validated
const match = useMatch("/posts/:id"); // params | null
const nav = useNavigation(); // { status, isLoading, isPending }
const page = usePage<"/posts/:id">(); // { url, props (typed), session, head }
useBlocker((next, current) => formIsDirty);
```

## 5. Link

```tsx
<Link to="/posts/:id" params={{ id }} search={{ page: 2 }} prefetch="intent">
  Read
</Link>
<Link to="/files/*" params={{ "*": "a/b.txt" }}>File</Link>
<Link to="/docs" target="_blank" rel="noopener">Docs</Link>   // plain anchor
```

`prefetch`: `false | true | "intent" | "viewport" | (href) => void`.
Default `false` (policy), or the page's `preload` setting.

## 6. Error and control flow

```ts
redirect("/login"); // 302
redirect("https://sso.example.com", { external: true, status: 303 });
notFound("Post not found");
badRequest("Invalid page", { page: ["must be positive"] });
```

`redirect` validates same-origin unless `external: true`. Status is a typed
union of redirect statuses.

## 7. Islands (exclusive mode)

```tsx
export const Counter = defineIsland(CounterView, {
  name: "counter",
  hydrate: "visible",
});
// server document without a full-app root:
<div>{renderIsland(Counter, { start: 3 })}</div>;
// client entry, only when the document has no hydrateApp root:
hydrateIslands({ counter: Counter });
```

Mixing `hydrateApp` and `hydrateIslands` on one document is a development
error in the target.

## 8. Serialization and hydration

```ts
const seed = serializeSeed(payload); // devalue wrapper, escaped
const value = parseSeed(window.__KWIVA__); // validates version
hydrateApp({ pages, layouts, tree, pageModules, layoutModules, flags });
```

## 9. Document rendering

```ts
renderDocument({ head, body, seed, clientScript, extraScripts, nonce });
documentPrologue(head);
documentPrologueWithSeed(head, seed, nonce);
documentEpilogue({ seed, clientScript, extraScripts, omitSeed, nonce });
renderHead(head, fallbackTitle); // string
```

Target addition: a `DocumentProps` component contract for custom documents
(_(uncertain)_ whether to model it as a React component or a config object).

## 10. Assets

```ts
const manifest = parseAssetManifest(JSON.parse(await file.text()));
assetUrl(manifest, "client.js"); // "/assets/client-a1b2.js"
assetTags(manifest, "client"); // { head, script, preload }
```

## 11. Typed navigation register (generated)

```ts
declare module "@kwivajs/ui" {
  interface RegisteredPages {
    "/": { params: {} };
    "/posts/:id": {
      params: { readonly id: string };
      search: { readonly page?: number };
      load: { readonly post: Post };
    };
  }
}
```

## 12. Deprecations and removals

| API                                        | Action                              | Major |
| ------------------------------------------ | ----------------------------------- | ----- |
| `renderPage`                               | remove (use `renderRoute`)          | next  |
| `pageTree`, `pageDescriptors`              | move to internal                    | next  |
| `page.preload`                             | remove or implement via Link policy | next  |
| v1 envelope aliases (`component`, `props`) | remove                              | next  |
| `prefetchRoute` (ui)                       | rename `prefetchRouteData`          | next  |
| `invalidateRoute` (ui)                     | rename `invalidateRouteCache`       | next  |
| islands + hydrateApp mixing                | hard error                          | next  |
