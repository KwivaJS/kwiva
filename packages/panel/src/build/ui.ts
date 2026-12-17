// CLI-facing UI-kit helpers. These only copy source; they do not hide engines.

import {
  bunExists,
  bunJoinPath,
  bunReadText,
  bunWriteText,
} from "@kwivajs/core/bun-native";

export async function addUiComponent(
  root: string,
  name: string
): Promise<string> {
  const source = bunJoinPath(
    root,
    "node_modules",
    "@kwiva",
    "ui-kit",
    "src",
    "primitives",
    "shadcn",
    `${name}.tsx`
  );
  const target = bunJoinPath(root, "src", "ui", "components", `${name}.tsx`);
  if (!(await bunExists(source)))
    throw new Error(`ui-kit component ${name} not found`);
  const body = await bunReadText(source);
  const rewritten = body.replace(
    /from\s+["']\.\/[^"']+["']/g,
    'from "@kwivajs/ui-kit"'
  );
  await bunWriteText(target, rewritten);
  return target;
}

export async function diffUiComponents(root: string): Promise<string[]> {
  const dir = bunJoinPath(root, "src", "ui", "components");
  if (!(await bunExists(dir))) return [];
  const names = [...new Bun.Glob("*.tsx").scanSync(dir)].sort();
  return names;
}

export async function renderUiGallery(root: string): Promise<string[]> {
  const dir = bunJoinPath(root, "src", "ui", "gallery");
  if (!(await bunExists(dir))) return [];
  return [...new Bun.Glob("*.tsx").scanSync(dir)].sort();
}
