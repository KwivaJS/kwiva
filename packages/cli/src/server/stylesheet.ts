// Stylesheet entry discovery for the client bundle.
//
// Tailwind is an app dev-dependency, never a CLI dependency. This module keeps
// its resolution and the extra entrypoint out of `build.ts` so that file stays
// within the size budget.

import {
  bunDirname,
  bunExists,
  bunJoinPath,
  bunRelativePath,
  bunResolvePath,
} from "@kwivajs/core/bun-native";

/** Conventional stylesheet entry locations, in discovery order. */
const STYLE_CANDIDATES = ["src/ui/styles.css", "src/styles.css"] as const;

/**
 * Locate the app's stylesheet and, when it uses Tailwind v4, compile it with
 * the locally installed `@tailwindcss/cli`. The compiled file is returned as an
 * extra Bun.build entrypoint.
 */
export async function stylesheetEntrypoint(
  root: string,
  kwivaDir: string
): Promise<string | undefined> {
  let input: string | undefined;
  for (const candidate of STYLE_CANDIDATES) {
    const path = bunJoinPath(root, ...candidate.split("/"));
    if (await bunExists(path)) {
      input = path;
      break;
    }
  }
  if (input === undefined) return undefined;

  const source = await Bun.file(input).text();
  if (!source.includes('@import "tailwindcss"')) return input;

  let cli: string | undefined;
  try {
    const manifest = Bun.resolveSync("@tailwindcss/cli/package.json", root);
    cli = bunJoinPath(manifest, "..", "dist", "index.mjs");
    if (!(await bunExists(cli))) cli = undefined;
  } catch {
    cli = undefined;
  }
  if (cli === undefined) return undefined;

  const output = bunJoinPath(kwivaDir, "styles.compiled.css");
  const result = Bun.spawnSync(["bun", cli, "-i", input, "-o", output], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    throw new Error(
      `tailwind compile failed:\n${new TextDecoder().decode(result.stderr).trim()}`
    );
  }
  await rewriteRelativeUrls(input, output, root);
  return output;
}

/**
 * Tailwind keeps `url()` values relative to the stylesheet that declared them
 * (often an imported package), but the compiled file lives under `src/.kwiva`.
 * Resolve each URL against the app stylesheet and every imported package
 * stylesheet, then re-base it from the emitted location.
 */
async function rewriteRelativeUrls(
  input: string,
  output: string,
  root: string
): Promise<void> {
  const css = await Bun.file(output).text();
  const source = await Bun.file(input).text();
  const bases = new Set<string>([bunDirname(input)]);
  for (const match of source.matchAll(/@import\s+["']([^"']+)["']/g)) {
    const specifier = match[1];
    if (specifier === undefined) continue;
    if (specifier.startsWith(".")) {
      bases.add(bunDirname(bunResolvePath(bunDirname(input), specifier)));
      continue;
    }
    try {
      bases.add(bunDirname(Bun.resolveSync(specifier, root)));
      bases.add(bunResolvePath(root, "node_modules", specifier));
    } catch {
      // Unresolvable import: the URL keeps its original value.
    }
  }
  const to = bunDirname(output);
  const rewritten = css.replace(
    /url\((['"]?)(\.{0,2}\/[^'")]+)\1\)/g,
    (match, quote: string, relative: string) => {
      for (const base of bases) {
        const candidate = bunResolvePath(base, relative);
        if (Bun.file(candidate).size > 0) {
          const rebased = bunRelativePath(to, candidate);
          const url = rebased.startsWith(".") ? rebased : `./${rebased}`;
          return `url(${quote}${url}${quote})`;
        }
      }
      return match;
    }
  );
  if (rewritten !== css) await Bun.write(output, rewritten);
}
