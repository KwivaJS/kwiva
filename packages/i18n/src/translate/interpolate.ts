// `:name` placeholder interpolation.

/** Values usable in a `:name` placeholder. */
export type TransParams = Record<
  string,
  string | number | bigint | boolean | Date | null | undefined
>;

const PLACEHOLDER = /:([A-Za-z_][A-Za-z0-9_]*)/g;

/** Replace `:name` placeholders; unknown placeholders are left untouched. */
export function interpolate(
  template: string,
  params: TransParams = {}
): string {
  return template.replace(PLACEHOLDER, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}
