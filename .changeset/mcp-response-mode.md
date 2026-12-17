---
"@kwivajs/mcp": minor
---

Add `mcp.responseMode` (`auto` | `sse` | `json`, default `auto`) and `mcp.resolveScope` to the MCP config section. `auto` lets the HTTP transport upgrade to SSE only when an exchange needs it, so mid-call notifications are preserved; `json` stays available as an explicit opt-in that drops them. A config-provided scope resolver satisfies the authenticated-HTTP requirement, with the `defineApp` declaration as an override.
