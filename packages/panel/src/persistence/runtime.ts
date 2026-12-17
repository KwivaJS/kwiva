// Process-local handle to the booted Panel stores. The prune job runs outside
// the request context, so it reads the stores from here.

import type { PanelConfig } from "../config";
import type { PanelStores } from "./stores";

interface PanelPersistence {
  readonly stores: PanelStores;
  readonly config: PanelConfig;
}

let current: PanelPersistence | undefined;

export function setPanelPersistence(value: PanelPersistence | undefined): void {
  current = value;
}

export function getPanelPersistence(): PanelPersistence | undefined {
  return current;
}
