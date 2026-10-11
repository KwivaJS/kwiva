// guard() — standalone group helper, equivalent to `builder.guard(options, setup)`.
// Prefer the builder method inside `defineController`; this free function
// exists for composing route groups programmatically.

import type { ControllerBuilder, GuardOptions } from "./define-controller";

export type { GuardOptions } from "./define-controller";

/** Scope a builder with shared middleware/hooks/schemas. */
export function guard(
  builder: ControllerBuilder,
  options: GuardOptions,
  setup: (g: ControllerBuilder) => void
): void {
  builder.guard(options, setup);
}
