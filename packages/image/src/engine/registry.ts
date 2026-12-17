// Default engine registry. The adapter is created on first use and can be
// swapped in tests; it is never part of the public barrel.

import { createSharpEngine } from "./sharp-adapter";
import type { ImageEngine } from "./types";

let engine: ImageEngine | undefined;

/** The process-wide engine (sharp in production). */
export function getImageEngine(): ImageEngine {
  engine ??= createSharpEngine();
  return engine;
}

/** Replace the engine (tests); pass undefined to restore the default. */
export function setImageEngine(next: ImageEngine | undefined): void {
  engine = next;
}
