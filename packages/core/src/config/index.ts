// @kwiva/core — config domain: defineConfig, loadConfig, env overrides.
export { defineConfig } from "./define-config";
export type {
  ConfigDefinition,
  AppConfig,
  LoggerConfig,
} from "./define-config";
export { loadConfig, envVarFor } from "./loader";
