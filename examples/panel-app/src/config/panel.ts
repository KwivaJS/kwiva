import { defineConfig } from "@kwiva/core";
import type { PanelConfigInput } from "@kwiva/panel";

// Panel merges this section over DEFAULT_PANEL_CONFIG at boot, so only the
// values this app overrides are listed here.
export default defineConfig<PanelConfigInput>({
  enabled: true,
  route: "/panel",
});
