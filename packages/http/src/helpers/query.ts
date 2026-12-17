// QUERY method helpers (PAR-058).
//
// QUERY is the safe, body-carrying HTTP method (draft-ietf-httpbis-safe-method-
// w-body): the request content is identified by `Content-Type`, and a server
// advertises the media types it understands with `Accept-Query` on responses.
// These helpers cover both sides of that negotiation.

const ACCEPT_QUERY = "accept-query";
const CONTENT_TYPE = "content-type";

/** Media type token pair (`type/subtype`). */
const MEDIA_TYPE = /^[!#$%&'*+\-.^_`|~0-9a-z]+\/[!#$%&'*+\-.^_`|~0-9a-z]+$/;

/** Split a header value (or a list) into normalized, non-empty media types. */
function mediaTypesOf(value: string | readonly string[]): string[] {
  const entries = typeof value === "string" ? [value] : value;
  return entries
    .flatMap((entry) => entry.split(","))
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "");
}

/** Base media type of a value (parameters such as `charset` dropped). */
function baseType(value: string): string {
  return (value.split(";")[0] ?? "").trim().toLowerCase();
}

/**
 * Append media types to a response's `Accept-Query` header. Existing values
 * are kept and duplicates dropped. Returns the same `headers` for chaining.
 */
export function appendAcceptQuery(
  headers: Headers,
  mediaTypes: string | readonly string[]
): Headers {
  const merged = mediaTypesOf(headers.get(ACCEPT_QUERY) ?? "");
  for (const mediaType of mediaTypesOf(mediaTypes)) {
    if (!merged.includes(mediaType)) merged.push(mediaType);
  }
  if (merged.length > 0) headers.set(ACCEPT_QUERY, merged.join(", "));
  return headers;
}

/** Error contract for a rejected QUERY content type. */
function queryError(
  status: number,
  code: string,
  message: string,
  accepted: readonly string[]
): Response {
  const headers = new Headers();
  if (accepted.length > 0) headers.set(ACCEPT_QUERY, accepted.join(", "));
  return Response.json({ error: { code, message } }, { status, headers });
}

/**
 * Require a QUERY request `Content-Type` accepted by the route and return the
 * matched base media type (parameters such as `charset` are ignored).
 *
 * Rejections are thrown as `Response`s (the pipeline error boundary passes
 * them through unchanged):
 * - `400` when `Content-Type` is missing (content must declare its type);
 * - `422` when it is malformed (a declared type that cannot be processed);
 * - `415` when it is well-formed but not accepted (the response carries
 *   `Accept-Query` with the accepted list).
 */
export function requireQueryContentType(
  request: Request,
  accepted: string | readonly string[]
): string {
  const acceptedTypes = mediaTypesOf(accepted);
  const header = request.headers.get(CONTENT_TYPE);
  if (header === null || header.trim() === "") {
    throw queryError(
      400,
      "BAD_REQUEST",
      "QUERY requires a Content-Type header",
      acceptedTypes
    );
  }
  const mediaType = baseType(header);
  if (!MEDIA_TYPE.test(mediaType)) {
    throw queryError(
      422,
      "VALIDATION",
      `Malformed Content-Type: ${header}`,
      acceptedTypes
    );
  }
  if (!acceptedTypes.map(baseType).includes(mediaType)) {
    throw queryError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      `Unsupported QUERY Content-Type: ${mediaType}`,
      acceptedTypes
    );
  }
  return mediaType;
}
