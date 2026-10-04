import { defineConfig } from "@kwiva/config"

export default defineConfig("auth", {
	defaults: {
		basePath: "/api/auth",
		// Better Auth plugins are configured declaratively (organization = tenants).
		plugins: {
			organization: {},
		},
	},
})
