---
"@kwiva/cli": minor
---

R2a: add `defineCommand` (typed options, generated help, `src/app/commands/`
discovery and dispatch) and one `kwiva make:<construct>` generator per
factory (18 constructs). Boot now validates and applies the `mail` and
`events` config sections through a single seam (`loadAppConfig`).
