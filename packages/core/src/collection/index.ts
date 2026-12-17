// @kwivajs/core — curated Collection (ADR-0023).
export { Collection, collect } from "./collection";
export { collapse, dot, flip, pad, undot } from "./shape";
export { avg, countBy, max, median, min, mode, sum } from "./aggregate";
export {
  chunk,
  groupBy,
  keyBy,
  nth,
  partition,
  pluck,
  sliding,
  soleMatches,
  split,
  splitIn,
} from "./structure";
export {
  diff,
  except,
  intersect,
  merge,
  only,
  union,
  unique,
  where,
} from "./sets";
export type { Comparator, KeySelector } from "./types";
