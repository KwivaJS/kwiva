# @kwiva/http

## 0.1.0

### Minor Changes

- df47fd6: Add `defineContract`, the typed request/response contract factory (ADR-0015). A contract bundles sectioned request schemas (`body`, `query`, `params`, `headers`, `cookie`) with `authorize`/`prepare` hooks and a response side (`schema`, `status`, `transform`), and types the route handler's `ctx.input` from the declared schemas. Route params also infer from the path template, with an explicit `params` schema winning. The pipeline now validates every declared input section (previously only `body`/`query` ran). Fully backward compatible: raw `input`/`output` routes keep working with untyped `ctx`.
- df47fd6: Event broadcasting bridge: broadcastEvent/emitAndBroadcast map declarative domain-event broadcast config onto WS channels; WS routes hidden from the OpenAPI spec.
- 636e9be: Elysia routes, pipeline, WebSocket, OpenAPI, SSE.
- 939f7da: Scalar OpenAPI docs via the Elysia plugin: valibot route contracts render as request/response schemas (converted by @valibot/to-json-schema), model IR renders as components.schemas, /docs serves a customizable Scalar UI. Routes carry docs-only detail — Kwiva validation stays authoritative. Adds the `v` schema-builder re-export and route `description`.

### Patch Changes

- df47fd6: Re-enter stashed auth scope around downstream pipeline phases; optional ctx.can.
- df47fd6: Close WebSocket sockets on generator return.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
- Updated dependencies [c1148ef]
- Updated dependencies [868888c]
  - @kwiva/core@0.1.1
  - @kwiva/data@0.1.1
  - @kwiva/events@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwiva/core@0.1.0
  - @kwiva/data@0.1.0
