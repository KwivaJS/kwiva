// In-memory HTTP fake: installs a handler, records every request, and backs
// the `http.fake()` / assertion surface. No network, no server.

import type {
  FakeHandler,
  FakeInput,
  FakeResponseInit,
  FakeResult,
  RecordedRequest,
} from "./types";

interface FakeState {
  handler: FakeHandler;
}

let state: FakeState | undefined;
let recorded: RecordedRequest[] = [];

function responseOf(value: FakeResult): Response {
  if (value instanceof Response) return value;
  const init: FakeResponseInit = value;
  const headers = new Headers(init.headers);
  let body: BodyInit | null = null;
  if (typeof init.body === "string") {
    body = init.body;
  } else if (init.body instanceof Uint8Array) {
    body = new Uint8Array(init.body);
  } else if (init.body !== undefined) {
    body = JSON.stringify(init.body);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
  }
  return new Response(body, { status: init.status ?? 200, headers });
}

function handlerOf(input: FakeInput): FakeHandler {
  if (typeof input === "function") return input;
  if (!Array.isArray(input)) return () => input;
  const queue = [...input];
  return () => {
    const next = queue.shift();
    if (next === undefined) {
      throw new Error("http fake ran out of queued responses");
    }
    return next;
  };
}

/** Install a fake (handler, single response, or queue of responses). */
export function installFake(input: FakeInput): void {
  state = { handler: handlerOf(input) };
  recorded = [];
}

/** Remove the fake and the recorded requests. */
export function restoreFake(): void {
  state = undefined;
  recorded = [];
}

/** True while a fake is installed. */
export function isFaking(): boolean {
  return state !== undefined;
}

/** Record one request (called for every attempt, faked or real). */
export function recordRequest(request: RecordedRequest): void {
  recorded.push(request);
}

/** Produce the fake's response for a request. */
export async function replyWithFake(
  request: RecordedRequest
): Promise<Response> {
  if (state === undefined) throw new Error("no HTTP fake installed");
  return responseOf(await state.handler(request));
}

/** Requests recorded since the last `fake()` / `restore()`. */
export function sentRequests(): readonly RecordedRequest[] {
  return recorded;
}

export function assertSent(
  predicate?: (request: RecordedRequest) => boolean
): void {
  const matched =
    predicate === undefined ? recorded.length > 0 : recorded.some(predicate);
  if (matched) return;
  throw new Error(
    predicate === undefined
      ? "expected an HTTP request to be sent, but none was"
      : "expected a matching HTTP request to be sent, but none matched"
  );
}

export function assertSentCount(count: number): void {
  if (recorded.length === count) return;
  throw new Error(
    `expected ${count} HTTP request(s), recorded ${recorded.length}`
  );
}

export function assertNothingSent(): void {
  if (recorded.length === 0) return;
  throw new Error(`expected no HTTP requests, recorded ${recorded.length}`);
}
