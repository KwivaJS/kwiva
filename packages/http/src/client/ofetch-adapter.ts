// Sealed outbound HTTP engine seam. This is the only file in the repository
// allowed to import `ofetch`; everything else talks to the `FetchImplementation`
// interface below. Tests swap the implementation instead of hitting the network.

import { ofetch } from "ofetch";

/** The fetch surface the client needs (ofetch's native fetch). */
export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

/** A normalized outbound request handed to the engine. */
export interface AdapterRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: BodyInit;
  signal?: AbortSignal;
}

/** The injectable engine seam. */
export interface FetchImplementation {
  fetch: FetchLike;
}

const ofetchImplementation: FetchImplementation = { fetch: ofetch.native };

let implementation: FetchImplementation = ofetchImplementation;

/** Build an implementation around a fetch function (default: ofetch's). */
export function createOfetchImplementation(
  fetchImpl: FetchLike = ofetch.native
): FetchImplementation {
  return { fetch: fetchImpl };
}

/** Install an implementation (a fetch function or a full implementation). */
export function setFetchImplementation(
  next?: FetchImplementation | FetchLike
): void {
  if (next === undefined) {
    implementation = ofetchImplementation;
    return;
  }

  implementation = typeof next === "function" ? { fetch: next } : next;
}

/** The currently installed implementation. */
export function getFetchImplementation(): FetchImplementation {
  return implementation;
}

/** Send one adapter request through the installed implementation. */
export async function dispatchRequest(
  request: AdapterRequest
): Promise<Response> {
  const { fetch } = getFetchImplementation();
  return fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
  });
}
