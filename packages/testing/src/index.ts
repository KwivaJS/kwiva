// @kwivajs/testing — the in-process test harness (ADR-0024).
//
// `withApp` boots the real app in-process (no network), wires the
// fresh-PGLite-per-test lifecycle by default, and hands the test an
// in-process client. Re-exports carry the ergonomic full surface:
// `defineFactory` (owned by `@kwivajs/data`, F-DX-04), the data test
// lifecycle (`@kwivajs/data/testing`), and the fakes owned by their
// packages (`fakeQueue`, event fakes) — engines are never imported here.
export {
  createHttpHelpers,
  withApp,
  type HttpHelpers,
  type WithAppContext,
  type WithAppOptions,
} from "./harness/with-app";
export {
  createTestClient,
  type TestClientOptions,
  type TestServerHandle,
} from "./harness/create-test-client";
export {
  bootAppFromRoot,
  type BootedRoot,
  type BootAppRootOptions,
} from "./boot/boot-app-root";
export { defineFactory } from "@kwivajs/data";
export {
  setupTestDb,
  teardownTestDb,
  truncateAll,
} from "@kwivajs/data/testing";
export { fakeQueue } from "@kwivajs/jobs";
export {
  fakeEvents,
  fakeFor,
  assertEmitted,
  assertEmittedTimes,
  assertListening,
  assertNotEmitted,
  assertNothingEmitted,
  emittedEvents,
  resetEvents,
  restoreEvents,
} from "@kwivajs/events";
