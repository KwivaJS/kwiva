// `kwiva build` — route tree + split client bundle into `dist/` (M4, V4).

import { bunJoinPath, bunWalkFiles } from "@kwiva/core";

import { buildClientBundle, cleanBuildOutput } from "../server/build";

/** Options for `kwiva build`. */
export interface BuildCommandOptions {
  outDir?: string;
  minify?: boolean;
}

/** Copy every emitted asset (entry, chunks, CSS, manifest) to `dist/client`. */
async function copyBuildOutput(from: string, to: string): Promise<void> {
  for (const relative of await bunWalkFiles(from)) {
    const data = await Bun.file(bunJoinPath(from, relative)).arrayBuffer();
    await Bun.write(bunJoinPath(to, relative), data);
  }
}

/** `kwiva build` — route tree + minified client bundle into `dist/`. */
export async function buildCommand(
  root: string,
  options: BuildCommandOptions = {}
): Promise<{
  outFile: string;
  routes: number;
  pages: number;
  assetManifestFile: string;
}> {
  const outDir = options.outDir ?? `${root}/dist`.split("\\").join("/");
  const stagingDir = bunJoinPath(root, "src", ".kwiva", "dist");
  const clientDir = bunJoinPath(outDir, "client");
  const built = await buildClientBundle(root, {
    outDir: stagingDir,
    minify: options.minify ?? true,
  });
  await cleanBuildOutput(clientDir);
  await copyBuildOutput(stagingDir, clientDir);

  const outFile = bunJoinPath(clientDir, "client.js");
  const assetManifestFile = bunJoinPath(clientDir, "asset-manifest.gen.json");
  console.log(
    `kwiva build → ${outFile} (${String(built.tree.routes)} routes, ${String(built.tree.pages)} pages)`
  );
  return {
    outFile,
    routes: built.tree.routes,
    pages: built.tree.pages,
    assetManifestFile,
  };
}
