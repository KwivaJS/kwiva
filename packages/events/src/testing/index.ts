// @kwiva/events — testing domain: event fakes and assertions.
export {
  assertEmitted,
  assertNotEmitted,
  assertNothingEmitted,
  emittedEvents,
  fakeEvents,
  restoreEvents,
} from "./fake";
export type { FakeableEvent, RecordedEmission } from "./fake";
