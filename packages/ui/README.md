# @kwivajs/ui

Server-rendered UI for Kwiva: pages with file-based routing, path-scoped
layouts, document/head rendering, islands and hydration, client navigation,
and hashed build assets.

The router is owned by Kwiva; React is the renderer and is sealed behind this
package's rendering surface.

## Install

```bash
bun add @kwivajs/ui
```

## What it owns

- `definePage` — `load`, `render`, `head`, middleware, `validateSearch`,
  `beforeLoad`, and error/pending/not-found boundaries.
- File-based routing (ADR-0014): a page's file path **is** its route.
- Layout resolution by path (ADR-0013): `root.tsx` wraps every page,
  `admin.tsx` wraps `/admin/**`, and ancestors compose outward.
- Document rendering: `renderDocument`, `renderPage`, `renderHead`,
  `renderErrorPage`, `renderNotFound`, `streamPage`.
- Islands and hydration: `defineIsland`, `renderIsland`, `hydrateIslands`,
  `serializeSeed`, `hydrateApp`.
- Client navigation: `createRouterTimeline`, `createVisit`, `Link`,
  `useNavigate`, `useLocation`, `useParams`, `useSearch`, `useMatch`,
  `useNavigation`, `useBlocker`, `prefetchRoute`, route cache helpers.
- Assets: `assetUrl`, `assetTags`, `parseAssetManifest`,
  `documentPrologue`/`documentEpilogue`.
- Route matching primitives used by the server and the CLI route tree.

## Usage

### Page

```tsx
// src/ui/pages/posts/index.tsx
import { definePage } from "@kwivajs/ui";
import { PostList } from "../../components/post-list";

export const postsIndexPage = definePage({
  load: async (ctx) => ({
    posts: await ctx.context.services.PostsService.listPage(ctx, { page: 1 }),
  }),
  render: ({ posts }) => <PostList posts={posts} />,
  head: () => ({ title: "Posts" }),
});
```

`load` prefetches on the server (and over the envelope on soft navigation);
its result feeds `render`. Pages are typed by their derived path params and
load result. Page middleware runs before `load` (auth, policies);
`redirect(path)` and `notFound()` throw control flow the renderer maps to 302
and 404 responses.

Out-of-tree pages use the explicit form:

```tsx
export const healthPage = definePage("/health", {
  render: () => <p>ok</p>,
});
```

### File-based routing

```text
src/ui/pages/
├── index.tsx          → /
├── posts/
│   ├── index.tsx      → /posts
│   └── $id.tsx        → /posts/:id
└── files/$.tsx        → /files/* (splat)
```

`kwiva dev` and `kwiva build` emit the route tree and types into
`src/.kwiva/types/route-tree.gen.ts`.

### Layouts

Layouts are plain components — no factory:

```text
src/ui/layouts/
├── root.tsx           # wraps every page
└── admin/
    └── users.tsx      # wraps /admin/users/**
```

The deepest path match wraps the page first; ancestors compose outward. The
renderer injects the render context (including `session`) as props alongside
`children`.

### Islands and hydration

```tsx
import { defineIsland } from "@kwivajs/ui";

export const Counter = defineIsland(CounterComponent, { name: "counter" });
```

`renderIsland` serializes props safely; `hydrateIslands` attaches them on the
client. `serializeSeed` and `hydrateApp` carry the initial router/query state.

### Navigation

```tsx
import { Link, useNavigate } from "@kwivajs/ui";

<Link to="/posts/:id" params={{ id: post.id }}>
  Read
</Link>;

const navigate = useNavigate();
navigate("/posts", { search: { page: 2 } });
```

`prefetch` on `Link` warms the route and its data on hover/focus.

## Main exports

`definePage`, `defineIsland`, `renderPage`, `renderDocument`, `renderHead`,
`renderErrorPage`, `renderNotFound`, `streamPage`, `pageTree`, `matchRoute`,
`matchPath`, `redirect`, `notFound`, `assetUrl`, `assetTags`, `Link`,
`useNavigate`, `useLocation`, `useParams`, `useSearch`, `useMatch`,
`useNavigation`, `useBlocker`, `createVisit`, `createRouterTimeline`,
`prefetchRoute`, `hydrateIslands`, `renderIsland`, `serializeSeed`,
`hydrateApp`, and their exported types.

## Documentation

- <https://kwiva.js.org>
- [Pages, routing and SSR](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/12-ui.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaui--pages-ssr-islands)
