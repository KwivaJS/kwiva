// @kwivajs/events — testing domain: event fakes and assertions.
export {
  assertEmitted,
  assertEmittedTimes,
  assertListening,
  assertNotEmitted,
  assertNothingEmitted,
  emittedEvents,
  fakeEvents,
  fakeFor,
  resetEvents,
  restoreEvents,
} from "./fake";
export type { FakeableEvent, RecordedEmission } from "./fake";
