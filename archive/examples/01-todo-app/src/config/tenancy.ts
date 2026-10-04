import { defineConfig } from "@kwiva/config"

export default defineConfig("tenancy", {
	defaults: {
		mode: "org",
		tenantField: "tenantId",
		models: "*",
	},
})
