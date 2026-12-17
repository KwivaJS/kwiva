// @kwivajs/data — search domain (ADR-0020). Config validation and federated
// dispatch live here.

export { validateSearchConfig } from "./search-config";
export type { SearchConfig, SearchConfigSection } from "./search-config";
export { searchAcross } from "./search-across";
export type {
  SearchHit,
  SearchAcrossOptions,
  SearchModelOptions,
} from "./search-across";
