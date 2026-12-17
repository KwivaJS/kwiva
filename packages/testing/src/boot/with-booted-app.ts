// Boot the real app around one callback: config, kernel, services, database,
// auth, MCP and the queue are available inside `fn`, and every resource is
// disposed afterwards even when `fn` throws.
//
// `bootAppFromRoot` is the same seam `kwiva dev` / `kwiva serve` use, so
// commands, scripts and tests share one boot path.

import {
  bootAppFromRoot,
  type BootAppRootOptions,
  type BootedRoot,
} from "./boot-app-root";

/**
 * Boot the app described by `options` (default: the current directory), run
 * `fn` with it, and always shut it down.
 */
export async function withBootedApp<T>(
  fn: (app: BootedRoot) => Promise<T> | T,
  options: BootAppRootOptions = {}
): Promise<T> {
  const app = await bootAppFromRoot(options);
  try {
    return await fn(app);
  } finally {
    await app.shutdown();
  }
}
