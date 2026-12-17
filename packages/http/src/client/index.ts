// @kwivajs/http client domain: outbound HTTP requests, fakes, and the typed
// error surface. The ofetch seam stays internal to `ofetch-adapter.ts`.

export { http } from "./http";
export type { Http } from "./http";
export { withBreaker, withBulkhead, withResilience } from "./resilience";
export type { RequestResilienceOptions } from "./resilience";
export { HttpError } from "./types";
export type {
  FakeHandler,
  FakeInput,
  FakeResponseInit,
  FakeResult,
  HttpErrorOptions,
  HttpMethod as HttpRequestMethod,
  HttpOptions,
  PendingRequest,
  RecordedRequest,
  RetryOptions,
  RetryPolicy,
} from "./types";
