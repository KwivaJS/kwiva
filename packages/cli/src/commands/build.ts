// `kwiva build` — route tree + minified client bundle into `dist/` (M4).

import { buildClientBundle } from "../server/build";

/** Options for `kwiva build`. */
export interface BuildCommandOptions {
  outDir?: string;
  minify?: boolean;
}

/** `kwiva build` — route tree + minified client bundle into `dist/`. */
export async function buildCommand(
  root: string,
  options: BuildCommandOptions = {}
): Promise<{ outFile: string; routes: number; pages: number }> {
  const outDir = options.outDir ?? `${root}/dist`.split("\\").join("/");
  const built = await buildClientBundle(root, {
    outDir: `${outDir}/client`.split("\\").join("/"),
    minify: options.minify ?? true,
  });
  console.log(
    `kwiva build → ${built.outFile} (${String(built.tree.routes)} routes, ${String(built.tree.pages)} pages)`
  );
  return {
    outFile: built.outFile,
    routes: built.tree.routes,
    pages: built.tree.pages,
  };
}
