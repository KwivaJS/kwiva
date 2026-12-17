// Bun-native filesystem and path helpers.
//
// Kwiva is a Bun framework: framework runtime code uses the Bun global APIs
// (`Bun.file`, `Bun.write`, `Bun.Glob`) and small string-based path utilities
// instead of `node:fs`, `node:path`, `node:url`, or `node:os`.
//
// These helpers are intentionally dependency-free. They are exported so every
// `@kwivajs/*` package can use one implementation without adding a package edge.

/** Normalize separators and duplicate slashes without changing case. */
export function bunNormalizePath(input: string): string {
  return input.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
}

/** True for POSIX roots and Windows drive roots (`/x`, `C:/x`, `\\server\x`). */
export function bunIsAbsolute(input: string): boolean {
  const path = bunNormalizePath(input);
  return path.startsWith("/") || /^[A-Za-z]:\//.test(path);
}

/**
 * Resolve path segments with `.`/`..` handling. Uses `process.cwd()` as the
 * base for relative input, matching `node:path.resolve` closely enough for
 * framework tooling.
 */
export function bunResolvePath(...parts: ReadonlyArray<string>): string {
  let absolute = false;
  let root = "";
  const stack: string[] = [];

  for (const part of parts) {
    if (part === "") continue;
    const normalized = bunNormalizePath(part);
    if (bunIsAbsolute(normalized)) {
      absolute = true;
      const drive = /^([A-Za-z]:)\//.exec(normalized)?.[1] ?? "";
      root = drive;
      stack.length = 0;
    }
    // Strip a Windows drive prefix before segment processing; it is the root.
    const segments = normalized.replace(/^[A-Za-z]:\//, "").split("/");
    for (const segment of segments) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") {
        const last = stack.at(-1);
        if (last !== undefined && last !== "..") stack.pop();
        else if (!absolute) stack.push("..");
        continue;
      }
      stack.push(segment);
    }
  }

  const body = stack.join("/");
  if (absolute) return `${root}/${body}`.replace(/\/{2,}/g, "/");
  return body === "" ? "." : body;
}

/** Join path segments (`.`/`..` are resolved like `node:path.join`). */
export function bunJoinPath(...parts: ReadonlyArray<string>): string {
  return bunResolvePath(...parts);
}

/** Directory portion of a path. */
export function bunDirname(input: string): string {
  const resolved = bunResolvePath(input);
  const index = resolved.lastIndexOf("/");
  if (index === -1) return ".";
  if (index === 0) return "/";
  return resolved.slice(0, index);
}

/** Relative path from `base` to `target` (POSIX-style separators). */
export function bunRelativePath(base: string, target: string): string {
  const from = bunResolvePath(base).split("/").filter(Boolean);
  const to = bunResolvePath(target).split("/").filter(Boolean);
  let shared = 0;
  while (
    shared < from.length &&
    shared < to.length &&
    from[shared] === to[shared]
  ) {
    shared += 1;
  }
  const segments = [
    ...Array.from({ length: from.length - shared }, () => ".."),
    ...to.slice(shared),
  ];
  return segments.length === 0 ? "." : segments.join("/");
}

/** File URL for a path, for dynamic `import()` without `node:url`. */
export function bunFileUrl(input: string): string {
  const path = bunResolvePath(input).replace(/#/g, "%23").replace(/\?/g, "%3F");
  return `file:///${path.replace(/^\/+/, "")}`;
}

/** Read a UTF-8 file. Parent directories are not created. */
export async function bunReadText(path: string): Promise<string> {
  return Bun.file(bunResolvePath(path)).text();
}

/** Write text (or bytes) to a file, creating parent directories as needed. */
export async function bunWriteText(
  path: string,
  data: string | Uint8Array | ArrayBuffer
): Promise<void> {
  await Bun.write(bunResolvePath(path), data);
}

/** True when the path exists as a file. */
export async function bunExists(path: string): Promise<boolean> {
  return Bun.file(bunResolvePath(path)).exists();
}

/** List files under a directory (POSIX-style relative paths). */
export async function bunWalkFiles(
  dir: string,
  options: { readonly pattern?: string } = {}
): Promise<string[]> {
  const glob = new Bun.Glob(options.pattern ?? "**/*");
  const out: string[] = [];
  const base = bunResolvePath(dir);
  for await (const entry of glob.scan({ cwd: base, onlyFiles: true })) {
    out.push(entry.split("\\").join("/"));
  }
  return out.sort();
}

/** Delete a file (no-op when missing). */
export async function bunRemoveFile(path: string): Promise<void> {
  const file = Bun.file(bunResolvePath(path));
  if (await file.exists()) await file.delete();
}
