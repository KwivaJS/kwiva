// Ambient request scope — the twin of `auth-als.ts`, used by the free
// `request()` helper. `@kwivajs/http` establishes the scope around each request;
// core stays engine-free and only holds the ALS primitive.

import { createAsyncLocalStorage } from "./async-storage";

const storage = createAsyncLocalStorage<Request>();

/** Run `fn` with `request` visible to `request()` (sync or async). */
export function runWithRequest<T>(request: Request, fn: () => T): T {
  return storage.run(request, fn);
}

/** The ambient Request, or undefined outside a request scope. */
export function currentRequest(): Request | undefined {
  return storage.getStore();
}
