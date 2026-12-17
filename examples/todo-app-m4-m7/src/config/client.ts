// Client section (`src/config/client.ts`, M4) — consumed by the generated
// browser entry (`initClient`).
//
// NOTE: this section ships to the browser (it is imported by the generated
// client entry), so it must stay engine-free — a plain object, not
// `defineConfig` from `@kwivajs/core` (core pulls `node:url`/`node:fs` for
// discovery and cannot be bundled for the browser).
const client = {
  baseUrl: "http://localhost:3000",
  credentials: "include",
  websocket: { url: "ws://localhost:3000" },
} as const;

export default client;
