---
"@kwiva/ui": major
"@kwiva/cli": minor
"@kwiva/core": minor
---

Rebuild the owned router around one generated, ranked route tree shared by the
server and browser. `Link` moves from `href` to typed `to`/`params`/`search`;
add `validateSearch`, `beforeLoad`, route boundaries, envelope v2, abortable and
deduplicated visits, a URL cache, zero-fetch history restore, prefetch,
blockers, scroll/focus/announcements, view transitions, and a router event
timeline. SSR emits the hydration seed in the prologue so streaming hydration
can start early. No router engine was adopted and page authoring stays a single
`definePage` in one file.
