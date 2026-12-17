// @kwivajs/i18n — catalog types, flattening and loading.
export { flattenCatalog, isPluralForms } from "./catalog";
export type {
  Catalog,
  CatalogEntry,
  CatalogNode,
  Catalogs,
  PluralCategory,
  PluralForms,
} from "./catalog";
export { DEFAULT_CATALOGS_DIR, loadCatalogs } from "./load-catalogs";
export type { LoadCatalogsOptions } from "./load-catalogs";
