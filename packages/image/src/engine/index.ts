// @kwivajs/image engine domain: the Kwiva-owned engine seam and its registry.
// The sharp adapter is intentionally NOT re-exported from the package root.
export { getImageEngine, setImageEngine } from "./registry";
export type { ImageEngine, RenderOptions } from "./types";
