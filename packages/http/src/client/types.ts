// Outbound HTTP client types: the pending-request builder, fake inputs, and
// the typed error thrown by `.throw()`.

/** Methods a pending request exposes. */
export type HttpMethod =
  "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "QUERY";

/** Retry tuning for a pending request. */
export interface RetryOptions {
  /** Base delay in milliseconds (doubles per attempt). Default 50. */
  backoffMs?: number;
  /** Randomize each delay by ±50%. Default false. */
  jitter?: boolean;
  /** Decide whether an attempt is retried. Default: 5xx + network errors. */
  when?: (error: unknown, response?: Response) => boolean;
}

/** Retry policy accepted by `http(url, { retry })`. */
export interface RetryPolicy extends RetryOptions {
  /** Number of retries after the first attempt. Default 1. */
  times?: number;
}

/** Per-request options (`http(url, init)`). */
export interface HttpOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  /** Shorthand for `Authorization: Bearer <token>`. */
  token?: string;
  /** Serialized as JSON when it is not already a BodyInit. */
  body?: unknown;
  /** Abort the attempt after this many milliseconds. */
  timeout?: number;
  retry?: number | RetryPolicy;
  /** Throw a typed `HttpError` on non-2xx responses. */
  throw?: boolean;
}

/** A request captured by the fake recorder. */
export interface RecordedRequest {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Convenience response shape a fake may return instead of a `Response`. */
export interface FakeResponseInit {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
}

export type FakeResult = Response | FakeResponseInit;

export type FakeHandler = (
  request: RecordedRequest
) => FakeResult | Promise<FakeResult>;

/** A handler, one response, or a queue of responses consumed in order. */
export type FakeInput = FakeHandler | FakeResult | FakeResult[];

/** Options for `HttpError`. */
export interface HttpErrorOptions {
  status: number;
  response?: Response;
  data?: unknown;
  cause?: unknown;
}

/** Typed error thrown by `.throw()` (and by timeouts). */
export class HttpError extends Error {
  readonly status: number;
  readonly response?: Response;
  readonly data?: unknown;

  constructor(message: string, options: HttpErrorOptions) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause }
    );
    this.name = "HttpError";
    this.status = options.status;
    this.response = options.response;
    this.data = options.data;
  }
}

/** Chainable request builder returned by `http(url)`. */
export interface PendingRequest {
  get(): PendingRequest;
  post(body?: unknown): PendingRequest;
  put(body?: unknown): PendingRequest;
  patch(body?: unknown): PendingRequest;
  delete(body?: unknown): PendingRequest;
  head(): PendingRequest;
  query(body?: unknown): PendingRequest;
  withHeaders(headers: Record<string, string>): PendingRequest;
  withToken(token: string): PendingRequest;
  timeout(ms: number): PendingRequest;
  retry(times: number, options?: RetryOptions): PendingRequest;
  /** Throw a typed `HttpError` on non-2xx responses. */
  throw(): PendingRequest;
  json<T = unknown>(): Promise<T>;
  text(): Promise<string>;
  raw(): Promise<Response>;
}
