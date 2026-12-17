import { defineConfig } from "@kwivajs/core";
import type { PanelConfigInput } from "@kwivajs/panel";

// Panel merges this section over DEFAULT_PANEL_CONFIG at boot, so only the
// values this app overrides are listed here. Panel owns the audit runtime and
// its retention job (ADR-0142), so audit settings live under `panel`.
export default defineConfig<PanelConfigInput>({
  enabled: true,
  route: "/panel",
  branding: { title: "Help Desk Operations" },
});
