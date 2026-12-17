// @kwivajs/ui/server — Bun-native server-only page serving (entry shim).
//
// The implementation lives in `./render/server`; this subpath stays at the
// package root so the published `exports` map and `dist/server.*` paths are
// unchanged.

export * from "./render/server";
export { validatePagesConfig } from "./pages/config";
export type { PageMiddlewareFactory, PagesConfig } from "./pages/config";
