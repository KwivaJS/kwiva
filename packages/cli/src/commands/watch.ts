// Dev watch — classify filesystem changes (M4, batch 4.1).

/** True for UI-only changes (rebuild, no respawn). */
export function isClientOnlyChange(relativePath: string): boolean {
  const normalized = relativePath.split("\\").join("/");
  if (!normalized.startsWith("src/")) return false;
  if (normalized.startsWith("src/.kwiva/")) return false;
  if (normalized.startsWith("src/ui/")) return true;
  if (/\.(css|scss|less)$/i.test(normalized)) return true;
  if (normalized === "src/config/client.ts") return true;
  if (normalized === "src/config/client.tsx") return true;
  return false;
}

/** Ignore generated output (breaks watch loops). */
export function isIgnorableChange(relativePath: string): boolean {
  const normalized = relativePath.split("\\").join("/");
  return (
    normalized.startsWith("src/.kwiva/") ||
    normalized.startsWith("src/ui/pages/panel/") ||
    normalized.startsWith("dist/") ||
    normalized.startsWith("node_modules/")
  );
}
