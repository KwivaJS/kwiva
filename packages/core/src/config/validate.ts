// Config validation — table-driven section checks (ADR-0013). Each core-known
// section registers a validator; `validate` runs the ones whose section is
// present. Invalid shapes throw `TypeError`.

import type {
  AppConfig,
  ConfigDefinition,
  LoggerConfig,
} from "./define-config";

type SectionValidator = (section: unknown) => void;

const LOGGER_LEVELS = ["debug", "info", "warn", "error"] as const;

/** Core-known section validators, keyed by section name. */
const SECTION_VALIDATORS: Record<string, SectionValidator> = {
  app: (value) => {
    const app = value as AppConfig;
    if (
      app.port !== undefined &&
      (typeof app.port !== "number" || !Number.isInteger(app.port))
    ) {
      throw new TypeError(
        `config.app.port must be an integer, got ${String(app.port)}`
      );
    }
  },
  logger: (value) => {
    const logger = value as LoggerConfig;
    if (
      logger.level !== undefined &&
      !(LOGGER_LEVELS as readonly string[]).includes(logger.level)
    ) {
      throw new TypeError(
        `config.logger.level must be one of debug|info|warn|error, got ${logger.level}`
      );
    }
  },
};

/** Validate the core-known sections of a merged config record. */
export function validate(config: ConfigDefinition): void {
  for (const [section, check] of Object.entries(SECTION_VALIDATORS)) {
    const value = config[section];
    if (value !== undefined) check(value);
  }
}

/** Run the owning packages' per-section validators (throws on invalid shape). */
export function runValidators(
  merged: Record<string, unknown>,
  validators: Record<string, (section: unknown) => void>
): void {
  for (const [section, validator] of Object.entries(validators)) {
    if (merged[section] !== undefined) {
      validator(merged[section]);
    }
  }
}
