// Small POSIX-style path helpers.
//
// Runtime code stays on the Bun-native path (no `node:path`), matching
// `@kwivajs/core`'s bun-native helpers. Catalog files are imported through a
// `file://` URL so the loader works on every platform.

/** Normalize separators, `.` and `..` without changing case. */
export function normalizePath(input: string): string {
  const normalized = input.replace(/\\/g, "/");
  const absolute =
    normalized.startsWith("/") || /^[A-Za-z]:\//.test(normalized);
  const drive = /^([A-Za-z]:)\//.exec(normalized)?.[1] ?? "";
  const segments: string[] = [];
  for (const segment of normalized.replace(/^[A-Za-z]:\//, "").split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length > 0 && segments.at(-1) !== "..") segments.pop();
      else if (!absolute) segments.push("..");
      continue;
    }
    segments.push(segment);
  }
  const joined = segments.join("/");
  if (absolute) return `${drive}/${joined}`.replace(/\/{2,}/g, "/");
  return joined === "" ? "." : joined;
}

/** Join path segments and normalize the result. */
export function joinPath(...parts: ReadonlyArray<string>): string {
  return normalizePath(parts.filter((part) => part !== "").join("/"));
}

/** Resolve a path against `process.cwd()` when it is relative. */
export function absolutePath(input: string): string {
  const normalized = normalizePath(input);
  if (normalized.startsWith("/") || /^[A-Za-z]:\//.test(normalized)) {
    return normalized;
  }
  return normalizePath(`${process.cwd().replace(/\\/g, "/")}/${normalized}`);
}

/** `file://` URL for a path, safe for dynamic `import()`. */
export function pathToFileUrl(input: string): string {
  const absolute = absolutePath(input)
    .replace(/#/g, "%23")
    .replace(/\?/g, "%3F");
  return `file:///${absolute.replace(/^\/+/, "")}`;
}
