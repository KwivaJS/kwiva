// @kwiva/search — config, validation and federated dispatch for declarative
// Postgres FTS (ADR-0020/ADR-0022). No engine imports; Kysely stays sealed in
// @kwiva/data.

export { validateSearchConfig } from "./config";
export type { SearchConfig, SearchConfigSection } from "./config";
export { searchAcross } from "./federated";
export type { SearchHit } from "./federated";
