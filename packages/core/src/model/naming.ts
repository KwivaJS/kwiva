// Model IR — naming helpers.

/** camelCase → snake_case (10-database.md: model fields are camelCase,
 *  columns are snake_case, translated by the framework). */
export function toSnakeCase(name: string): string {
  return name
    .replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)
    .replace(/^_/, "");
}
