// Bounded snapshot of self-registered models per app root. Discovery imports
// once per process (module cache), so later boots of the same root reuse the
// snapshot; the cap keeps the process-global map from growing without limit.

import { boundOf, registeredModels } from "@kwivajs/data";

const MODELS_CACHE_LIMIT = 32;
const modelsByRoot = new Map<string, Array<{ name: string; model: object }>>();

function rememberModels(
  root: string,
  models: Array<{ name: string; model: object }>
): void {
  modelsByRoot.delete(root);
  modelsByRoot.set(root, models);
  while (modelsByRoot.size > MODELS_CACHE_LIMIT) {
    const oldest = modelsByRoot.keys().next().value;
    if (oldest === undefined) break;
    modelsByRoot.delete(oldest);
  }
}

/** Snapshot the app's self-registered models (discovery imports once). */
export function discoveredModels(
  root: string
): Array<{ name: string; model: object }> {
  const live = registeredModels().map((model) => ({
    name: boundOf(model)?.name ?? "",
    model,
  }));
  if (live.length > 0) {
    rememberModels(root, live);
    return live;
  }
  return modelsByRoot.get(root) ?? [];
}
