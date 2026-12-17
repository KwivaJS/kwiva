// Name transforms for `kwiva make:*` generators (kebab files, Pascal consts).
// Case conversion is delegated to `change-case`, sealed in @kwivajs/cli. The
// `words` helper stays for generators that need the raw segments.

import {
  kebabCase as toKebab,
  pascalCase as toPascal,
  snakeCase as toSnake,
} from "change-case";

/** Split an identifier into words (`BlogPost` / `blog-post` / `blog_post`). */
export function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 0);
}

/** `blog-post` → `BlogPost`. */
export function pascalCase(input: string): string {
  return toPascal(input);
}

/** `BlogPost` → `blog-post`. */
export function kebabCase(input: string): string {
  return toKebab(input);
}

/** `BlogPost` → `blog_post`. */
export function snakeCase(input: string): string {
  return toSnake(input);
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
