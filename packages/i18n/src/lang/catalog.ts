// Catalog types and flattening.
//
// App catalogs live in `src/lang/<locale>/<namespace>.ts` and default-export a
// nested record. A leaf is either a message string or a plural record keyed by
// CLDR category (`{ one, other }`). Flattening turns the tree into dot keys
// (`messages.welcome`) and keeps plural records intact.

/** CLDR plural categories understood by `Intl.PluralRules`. */
export type PluralCategory = Intl.LDMLPluralRule;

/** A message variant per plural category. CLDR requires `other`. */
export type PluralForms = Partial<Record<PluralCategory, string>>;

/** One flattened catalog value: a message or its plural variants. */
export type CatalogEntry = string | PluralForms;

/** A nested catalog value as authored in a `lang` file. */
export type CatalogNode = string | { [key: string]: CatalogNode };

/** One locale's flattened catalog: dot key -> entry. */
export type Catalog = Record<string, CatalogEntry>;

/** Every locale's catalog, keyed by locale tag. */
export type Catalogs = Record<string, Catalog>;

const PLURAL_CATEGORIES: ReadonlySet<string> = new Set([
  "zero",
  "one",
  "two",
  "few",
  "many",
  "other",
]);

/** True when a record is a plural-forms leaf (`other` plus only CLDR keys). */
export function isPluralForms(value: unknown): value is PluralForms {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.entries(value);
  if (entries.length === 0) return false;
  if (!entries.some(([key]) => key === "other")) return false;
  return entries.every(
    ([key, entry]) => PLURAL_CATEGORIES.has(key) && typeof entry === "string"
  );
}

/** Flatten a nested catalog tree into dot keys. */
export function flattenCatalog(node: CatalogNode, prefix = ""): Catalog {
  const catalog: Catalog = {};
  flattenInto(node, prefix, catalog);
  return catalog;
}

function flattenInto(node: CatalogNode, prefix: string, out: Catalog): void {
  if (typeof node === "string") {
    if (prefix !== "") out[prefix] = node;
    return;
  }
  if (typeof node !== "object" || node === null || Array.isArray(node)) {
    throw new TypeError(
      `catalog value at "${prefix || "<root>"}" must be a string or an object`
    );
  }
  if (prefix !== "" && isPluralForms(node)) {
    out[prefix] = node;
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    flattenInto(value, prefix === "" ? key : `${prefix}.${key}`, out);
  }
}
