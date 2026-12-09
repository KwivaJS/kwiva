// Event-name pattern matching — Laravel-style wildcard listeners (`ticket.*`)
// implemented with a small, dependency-free glob (`*` matches any segment).

/** True when `name` matches `pattern` (`*` matches any run of characters). */
export function matchesPattern(pattern: string, name: string): boolean {
  if (pattern === "*" || pattern === name) return true;
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`).test(name);
}
