// WebSocket routes are served natively by the engine (`engine/server.ts`
// matches a WS handshake and upgrades through `Bun.serve`). This module keeps
// the handler-facing `WsContext` type re-export.

export type { WsContext } from "./connection";
