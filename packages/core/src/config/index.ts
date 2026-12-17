// @kwivajs/core — config domain: defineConfig, loadConfig, env overrides.
export { defineConfig } from "./define-config";
export type {
  ConfigDefinition,
  AppConfig,
  LoggerConfig,
  CacheConfigLike,
  KvConfigLike,
} from "./define-config";
export { loadConfig } from "./loader";
export { checkEnvRefs, type EnvRefs, envVarFor, readEnvRef } from "./env";
