---
"@kwiva/client": minor
"@kwiva/ui": minor
"@kwiva/cli": minor
"@kwiva/testing": patch
---

Automatic SSR query-cache hydration. Buffered document renders now create one
isolated query client per request, discovery-render the page tree so
`useResource` / `useList` / `useInfiniteList` start their fetches, await them,
and embed the dehydrated cache in the hydration seed; the browser restores it
through `ClientProvider` on first render. `@kwiva/ui` drives the lifecycle
through the opaque `QueryRendering` seam and injects `queryClient` /
`queryState` layout props, so TanStack Query stays sealed in `@kwiva/client`.
`@kwiva/client` adds `flushQueryClient`, `clearQueryCache`,
`createQueryRendering`, `ClientProviderProps`, and `SsrQueryRendering`; the
shared boot seam configures the typed client in-process for server query
calls. `kwiva new` generates `src/ui/layouts/root.tsx` with `ClientProvider`.
Streaming renders and JSON envelopes keep their existing behavior.
