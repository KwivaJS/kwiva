// Stylesheet entry discovery for the client bundle.
//
// Tailwind is an app dev-dependency, never a CLI dependency. This module keeps
// its resolution and the extra entrypoint out of `build.ts` so that file stays
// within the size budget.

import { bunExists, bunJoinPath } from "@kwiva/core/bun-native";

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
  return output;
}
