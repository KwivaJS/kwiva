// @kwiva/search — additive re-export shim. Config validation and federated
// dispatch now live in @kwiva/data (the only SQL-writing package, ADR-0020).
// Every pre-existing export name is preserved for current consumers.

export { validateSearchConfig, searchAcross } from "@kwiva/data";
export type { SearchConfig, SearchConfigSection, SearchHit } from "@kwiva/data";
