// `kwiva build` — route tree + split client bundle into `dist/` (M4, V4).

import type { CommandIO } from "@kwiva/core";
import { bunJoinPath, bunWalkFiles } from "@kwiva/core/bun-native";

import { createOutput } from "../io/output";
import { buildClientBundle, cleanBuildOutput } from "../server/build";

/** Options for `kwiva build`. */
export interface BuildCommandOptions {
  outDir?: string;
  minify?: boolean;
  io?: CommandIO;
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
  const outDir =
    options.outDir !== undefined && options.outDir !== ""
      ? options.outDir
      : `${root}/dist`.split("\\").join("/");
  const stagingDir = bunJoinPath(root, "src", ".kwiva", "dist");
  const clientDir = bunJoinPath(outDir, "client");
  const sourceDir = bunJoinPath(root, "src");
  for (const candidate of new Set([
    bunJoinPath(clientDir),
    bunJoinPath(root, outDir, "client"),
  ])) {
    if (candidate === sourceDir || candidate.startsWith(`${sourceDir}/`)) {
      throw new TypeError(
        `build: refusing to write output inside the app source (${candidate})`
      );
    }
  }
  const built = await buildClientBundle(root, {
    outDir: stagingDir,
    minify: options.minify ?? true,
  });
  await cleanBuildOutput(clientDir);
  await copyBuildOutput(stagingDir, clientDir);

  const outFile = bunJoinPath(clientDir, "client.js");
  const assetManifestFile = bunJoinPath(clientDir, "asset-manifest.gen.json");
  (options.io ?? createOutput()).line(
    `kwiva build → ${outFile} (${String(built.tree.routes)} routes, ${String(built.tree.pages)} pages)`
  );
  return {
    outFile,
    routes: built.tree.routes,
    pages: built.tree.pages,
    assetManifestFile,
  };
}
