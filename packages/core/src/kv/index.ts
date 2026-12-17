// @kwivajs/core — kv domain: raw key-value store (ADR-0019).
export { Kv, KvView, createKv, getKv, initKv, resetKv } from "./kv";
export type { KvSetOptions } from "./kv";
export { KvMounts, normalizeMountBase } from "./mount";
export type { KvMount, KvMountConfig, KvMountOptions } from "./mount";
