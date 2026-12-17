// Response helpers and the plain-value → Response mapping (matches the
// framework's previous engine behavior: strings stay text, objects become
// JSON, null/undefined become an empty 200).

import {
  stream as openStream,
  type StreamOptions,
  type StreamSetup,
} from "../stream";

export function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, init);
}

export function text(body: string, init?: ResponseInit): Response {
  return new Response(body, {
    status: 200,
    ...init,
    headers: { "content-type": "text/plain; charset=utf-8", ...init?.headers },
  });
}

export function html(body: string, init?: ResponseInit): Response {
  return new Response(body, {
    status: 200,
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", ...init?.headers },
  });
}

export function redirect(path: string, status = 302): Response {
  return new Response(null, { status, headers: { location: path } });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Serve a file through Bun's native file body (content-type from the name). */
export function file(path: string, init?: ResponseInit): Response {
  return new Response(Bun.file(path), init);
}

/** Open an SSE stream (`handler: ({ stream }) => stream(setup)`). */
export function stream(setup: StreamSetup, options?: StreamOptions): Response {
  return openStream(setup, options);
}

/** Convert a handler's plain return value into the wire response. */
export function toResponse(value: unknown): Response {
  if (value instanceof Response) return value;
  if (value === undefined || value === null) return new Response(null);
  if (typeof value === "string") return new Response(value);
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return new Response(String(value));
  }
  if (value instanceof ReadableStream) return new Response(value);
  if (value instanceof Blob) return new Response(value);
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return new Response(value as BodyInit);
  }
  return Response.json(value);
}
