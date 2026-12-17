// Page discovery for the browser entry (global pages + module pages).
//
// Entry-relative import paths: the generated entry lives in `src/.kwiva/`, so
// `src/ui/pages/posts/index.tsx` is `../ui/pages/posts/index` and
// `src/modules/blog/ui/pages/posts/index.tsx` is
// `../modules/blog/ui/pages/posts/index`.

import { derivePageRoute } from "@kwivajs/core";
import { bunJoinPath, bunWalkFiles } from "@kwivajs/core/bun-native";

/** One page file for the entry (pattern + import path). */
export interface EntryPage {
  readonly pattern: string;
  readonly importPath: string;
}

const PAGE_FILE = /\.(tsx|ts|jsx|js)$/;
const PAGE_EXTENSION = /\.(tsx|ts|jsx|js)$/;

function isPageFile(rel: string): boolean {
  return (
    PAGE_FILE.test(rel) && !rel.endsWith(".d.ts") && !rel.endsWith(".test.ts")
  );
}

/** Discover page files under the global tree and every module scope. */
export async function discoverPageFiles(root: string): Promise<EntryPage[]> {
  const out: EntryPage[] = [];
  const collect = async (base: string, prefix: string): Promise<void> => {
    let files: string[];
    try {
      files = await bunWalkFiles(base);
    } catch {
      return; // no pages directory yet
    }
    for (const rel of files) {
      if (!isPageFile(rel)) continue;
      out.push({
        pattern: derivePageRoute(rel),
        importPath: prefix + rel.replace(PAGE_EXTENSION, ""),
      });
    }
  };
  await collect(bunJoinPath(root, "src", "ui", "pages"), "../ui/pages/");
  let moduleFiles: string[] = [];
  try {
    moduleFiles = await bunWalkFiles(bunJoinPath(root, "src", "modules"), {
      pattern: "*/ui/pages/**/*",
    });
  } catch {
    moduleFiles = [];
  }
  for (const rel of moduleFiles) {
    if (!isPageFile(rel)) continue;
    // `<scope>/ui/pages/<page path>` → derive the route from the page path.
    const pageRel = rel.split("/").slice(3).join("/");
    out.push({
      pattern: derivePageRoute(pageRel),
      importPath: `../modules/${rel.replace(PAGE_EXTENSION, "")}`,
    });
  }
  out.sort((a, b) => (a.pattern < b.pattern ? -1 : 1));
  return out;
}
