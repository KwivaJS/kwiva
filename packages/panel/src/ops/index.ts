// Lazy ops surface: `@kwivajs/panel/ops`.

export { OPS_SCREENS, availableOps } from "./screens";
export type { OpsScreen } from "./screens";
export {
  auditOps,
  createOpsSource,
  eventsOps,
  healthOps,
  settingsOps,
} from "./source";
export type {
  OpsContext,
  OpsHandler,
  OpsPayload,
  OpsRow,
  OpsScreenKey,
  OpsSnapshot,
  OpsStat,
  PanelOpsSource,
} from "./source";
