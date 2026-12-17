// Emit Panel pages before route-tree codegen runs. `kwiva dev` builds the
// client in the parent process and boots the server in a child; without this
// the parent would generate routes before the pages exist.

import { loadPanelBuild } from "./app";
import { emitPanelPages } from "./pages";

export async function ensurePanelPages(root: string): Promise<string[]> {
  const build = await loadPanelBuild(root);
  if (build === undefined || !build.config.enabled) return [];
  return emitPanelPages(root, build.manifest, build.config);
}
