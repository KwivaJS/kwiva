// Outbound HTTP client: a chainable pending request on top of the sealed
// ofetch seam, with opt-in retry, timeout, and an in-memory fake.

import { dispatchRequest, type AdapterRequest } from "./ofetch-adapter";
import {
  assertNothingSent,
  assertSent,
  assertSentCount,
  installFake,
  isFaking,
  recordRequest,
  replyWithFake,
  restoreFake,
} from "./fake";
import {
  HttpError,
  type FakeInput,
  type HttpMethod,
  type HttpOptions,
  type PendingRequest,
  type RecordedRequest,
  type RetryOptions,
} from "./types";

const DEFAULT_BACKOFF_MS = 50;

function headerRecord(
  headers?: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    out[name.toLowerCase()] = value;
  }
  return out;
}

function isBodyInit(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream
  );
}

function isRetryable(error: unknown, response?: Response): boolean {
  if (error !== undefined) return true;
  return response !== undefined && response.status >= 500;
}

function backoffFor(attempt: number, options: RetryOptions): number {
  const base = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  const grown = base * 2 ** attempt;
  return options.jitter === true
    ? Math.round(grown * (0.5 + Math.random()))
    : grown;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function errorData(response: Response): Promise<unknown> {
  try {
    return await response.clone().json();
  } catch {
    try {
      return await response.clone().text();
    } catch {
      return undefined;
    }
  }
}

function errorMessage(data: unknown, response: Response): string {
  if (typeof data === "object" && data !== null) {
    const record = data as Record<string, unknown>;
    const nested =
      typeof record["error"] === "object" && record["error"] !== null
        ? (record["error"] as Record<string, unknown>)
        : record;
    if (typeof nested["message"] === "string") return nested["message"];
  }
  return `HTTP ${response.status} ${response.statusText}`.trim();
}

class Pending implements PendingRequest {
  private method: HttpMethod;
  private headers: Record<string, string>;
  private body: unknown;
  private timeoutMs: number | undefined;
  private retryTimes = 0;
  private retryOptions: RetryOptions = {};
  private throwOnError = false;

  constructor(
    private readonly url: string,
    init: HttpOptions = {}
  ) {
    this.method = init.method ?? "GET";
    this.headers = headerRecord(init.headers);
    this.body = init.body;
    this.timeoutMs = init.timeout;
    this.throwOnError = init.throw === true;
    if (init.token !== undefined) this.withToken(init.token);
    if (typeof init.retry === "number") {
      this.retry(init.retry);
    } else if (init.retry !== undefined) {
      this.retry(init.retry.times ?? 1, init.retry);
    }
  }

  get(): PendingRequest {
    return this.setMethod("GET");
  }

  post(body?: unknown): PendingRequest {
    return this.setMethod("POST", body);
  }

  put(body?: unknown): PendingRequest {
    return this.setMethod("PUT", body);
  }

  patch(body?: unknown): PendingRequest {
    return this.setMethod("PATCH", body);
  }

  delete(body?: unknown): PendingRequest {
    return this.setMethod("DELETE", body);
  }

  head(): PendingRequest {
    return this.setMethod("HEAD");
  }

  query(body?: unknown): PendingRequest {
    return this.setMethod("QUERY", body);
  }

  withHeaders(headers: Record<string, string>): PendingRequest {
    Object.assign(this.headers, headerRecord(headers));
    return this;
  }

  withToken(token: string): PendingRequest {
    this.headers["authorization"] = `Bearer ${token}`;
    return this;
  }

  timeout(ms: number): PendingRequest {
    this.timeoutMs = ms;
    return this;
  }

  retry(times: number, options: RetryOptions = {}): PendingRequest {
    this.retryTimes = Math.max(0, times);
    this.retryOptions = options;
    return this;
  }

  throw(): PendingRequest {
    this.throwOnError = true;
    return this;
  }

  async json<T = unknown>(): Promise<T> {
    const response = await this.execute();
    await this.ensureOk(response);
    return (await response.json()) as T;
  }

  async text(): Promise<string> {
    const response = await this.execute();
    await this.ensureOk(response);
    return response.text();
  }

  async raw(): Promise<Response> {
    const response = await this.execute();
    await this.ensureOk(response);
    return response;
  }

  private setMethod(method: HttpMethod, body?: unknown): PendingRequest {
    this.method = method;
    if (body !== undefined) this.body = body;
    return this;
  }

  private bodyInit(): BodyInit | undefined {
    const body = this.body;
    if (body === undefined || body === null) return undefined;
    if (isBodyInit(body)) return body;
    if (this.headers["content-type"] === undefined) {
      this.headers["content-type"] = "application/json";
    }
    return JSON.stringify(body);
  }

  private async attempt(signal?: AbortSignal): Promise<Response> {
    const body = this.bodyInit();
    const request: RecordedRequest = {
      method: this.method,
      url: this.url,
      headers: { ...this.headers },
      body: this.body,
    };
    recordRequest(request);
    if (isFaking()) return replyWithFake(request);
    const adapter: AdapterRequest = {
      url: this.url,
      method: this.method,
      headers: request.headers,
      ...(body === undefined ? {} : { body }),
      ...(signal === undefined ? {} : { signal }),
    };
    return dispatchRequest(adapter);
  }

  private shouldRetry(error: unknown, response?: Response): boolean {
    const predicate = this.retryOptions.when;
    return predicate === undefined
      ? isRetryable(error, response)
      : predicate(error, response);
  }

  private async execute(): Promise<Response> {
    for (let attempt = 0; attempt <= this.retryTimes; attempt++) {
      try {
        const response = await this.withTimeout((signal) =>
          this.attempt(signal)
        );
        if (
          attempt < this.retryTimes &&
          this.shouldRetry(undefined, response)
        ) {
          await delay(backoffFor(attempt, this.retryOptions));
          continue;
        }
        return response;
      } catch (error) {
        if (attempt < this.retryTimes && this.shouldRetry(error, undefined)) {
          await delay(backoffFor(attempt, this.retryOptions));
          continue;
        }
        throw error;
      }
    }
    throw new Error("HTTP request exhausted without a result");
  }

  private async withTimeout(
    run: (signal?: AbortSignal) => Promise<Response>
  ): Promise<Response> {
    const ms = this.timeoutMs;
    if (ms === undefined) return run();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new HttpError(`Request timed out after ${ms}ms`, { status: 0 }));
      }, ms);
    });
    try {
      return await Promise.race([run(controller.signal), timeout]);
    } catch (error) {
      if (controller.signal.aborted && !(error instanceof HttpError)) {
        throw new HttpError(`Request timed out after ${ms}ms`, {
          status: 0,
          cause: error,
        });
      }
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private async ensureOk(response: Response): Promise<void> {
    if (!this.throwOnError || response.ok) return;
    const data = await errorData(response);
    throw new HttpError(errorMessage(data, response), {
      status: response.status,
      response,
      data,
    });
  }
}

/** The `http` singleton: request builder plus fake/assertion helpers. */
export interface Http {
  (url: string, init?: HttpOptions): PendingRequest;
  fake(input: FakeInput): void;
  assertSent(predicate?: (request: RecordedRequest) => boolean): void;
  assertSentCount(count: number): void;
  assertNothingSent(): void;
  restore(): void;
}

function request(url: string, init?: HttpOptions): PendingRequest {
  return new Pending(url, init);
}

export const http: Http = Object.assign(request, {
  fake: installFake,
  assertSent,
  assertSentCount,
  assertNothingSent,
  restore: restoreFake,
});
