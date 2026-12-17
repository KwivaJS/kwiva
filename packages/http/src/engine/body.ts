// Request body decoding by content type. The body is read exactly once per
// request: the pipeline hands the decoded value to validation, the context and
// the handler, so no phase re-reads the stream.
//
// Raw capture (opt-in `rawBody()` middleware) clones the request BEFORE this
// read: the clone buffers the wire bytes, the original still feeds the body
// decoder, and no request stream is read twice.

/** Default raw capture cap (one MiB); the middleware marker may override it. */
const DEFAULT_RAW_BODY_LIMIT = 1024 * 1024;

/** 413 for a body over the capture cap (thrown Response → error boundary). */
function payloadTooLarge(maxBytes: number): Response {
  return Response.json(
    {
      error: {
        code: "BAD_REQUEST",
        message: `Raw body exceeds the ${maxBytes}-byte capture limit`,
      },
    },
    { status: 413 }
  );
}

/** Buffer the wire bytes from a clone, enforcing the size cap. */
export async function captureRawBody(
  request: Request,
  maxBytes: number = DEFAULT_RAW_BODY_LIMIT
): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw payloadTooLarge(maxBytes);
  }
  const bytes = new Uint8Array(await request.clone().arrayBuffer());
  if (bytes.byteLength > maxBytes) throw payloadTooLarge(maxBytes);
  return bytes;
}

/** Read the request body as JSON / form data / text (undefined when absent). */
export async function readBody(request: Request): Promise<unknown> {
  if (request.body === null) return undefined;
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  try {
    if (contentType.includes("application/json")) return await request.json();
    if (contentType.includes("multipart/form-data")) {
      return await request.formData();
    }
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await request.text();
      return Object.fromEntries(new URLSearchParams(text));
    }
    return await request.text();
  } catch {
    return undefined;
  }
}
