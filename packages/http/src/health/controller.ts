// createHealthController — mount the health routes as an internal controller.
//
// The controller is created by the boot seam, not discovered from app source:
// named checks come from `src/app/health/` and the paths from the optional
// `health` config section.

import {
  defineController,
  type Controller,
} from "../controller/define-controller";
import { createHealthHandler } from "./create-health-handler";
import type { HealthConfig } from "./config";
import type { HealthCheckMap } from "./run-health-checks";

/** Build the health controller for the discovered checks and config. */
export function createHealthController(
  checks: HealthCheckMap,
  config: HealthConfig = {}
): Controller {
  const handler = createHealthHandler({ checks, ...config });
  return defineController({
    routes: (api) => {
      handler.mount(api);
    },
  });
}
