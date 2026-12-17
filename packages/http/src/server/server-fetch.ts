// In-process server fetch (W7-06, PAR-048).
//
// Server-side code that wants to call its own HTTP routes (loaders, jobs,
// commands, MCP tools) goes through the installed in-process handler instead
// of the network. The handler is installed once at boot and dropped on
// shutdown; the shape mirrors Nitro's `$fetch`/server fetch seam.

import { KwivaError } from "@kwivajs/core";

/** In-process request handler: receives a Request, returns a Response. */
export type ServerFetchHandler = (
  request: Request
) => Response | Promise<Response>;

/** Origin used for relative paths (never dialed: the handler is in-process). */
const LOCAL_ORIGIN = "http://localhost";

let installed: ServerFetchHandler | undefined;

/** Install the in-process handler used by `serverFetch`. */
export function installServerFetch(handler: ServerFetchHandler): void {
  installed = handler;
}

/** Drop the installed handler (shutdown/tests). */
export function resetServerFetch(): void {
  installed = undefined;
}

function requestUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${LOCAL_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Normalize a path string or Request (plus init) into one Request. */
function toRequest(
  pathOrRequest: string | Request,
  init?: RequestInit
): Request {
  if (pathOrRequest instanceof Request) {
    return init === undefined
      ? pathOrRequest
      : new Request(pathOrRequest, init);
  }
  return new Request(requestUrl(pathOrRequest), init);
}

/**
 * Fetch a path or Request through the in-process handler. Throws a
 * `KwivaError` with code `CAPABILITY` when nothing is installed, so callers
 * see a clear framework error instead of a network attempt.
 */
export async function serverFetch(
  pathOrRequest: string | Request,
  init?: RequestInit
): Promise<Response> {
  const handler = installed;
  if (handler === undefined) {
    throw new KwivaError(
      "CAPABILITY",
      "serverFetch: no in-process fetch installed; call installServerFetch() during boot"
    );
  }
  return await handler(toRequest(pathOrRequest, init));
}
