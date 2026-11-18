// Name transforms for `kwiva make:*` generators (kebab files, Pascal consts).

/** Split an identifier into words (`BlogPost` / `blog-post` / `blog_post`). */
export function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 0);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** `blog-post` → `BlogPost`. */
export function pascalCase(input: string): string {
  return words(input).map(capitalize).join("");
}

/** `BlogPost` → `blog-post`. */
export function kebabCase(input: string): string {
  return words(input)
    .map((word) => word.toLowerCase())
    .join("-");
}

/** `BlogPost` → `blog_post`. */
export function snakeCase(input: string): string {
  return words(input)
    .map((word) => word.toLowerCase())
    .join("_");
}

/** Ensure a const name ends with `suffix` (no duplicated suffix). */
export function withSuffix(name: string, suffix: string): string {
  if (suffix.length === 0 || name.endsWith(suffix)) return name;
  return `${name}${suffix}`;
}

/** `YYYYMMDDHHMMSS` — migration file prefix. */
export function timestamp(date: Date): string {
  const part = (value: number): string => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}${part(date.getMonth() + 1)}${part(date.getDate())}` +
    `${part(date.getHours())}${part(date.getMinutes())}${part(date.getSeconds())}`
  );
}
