// Better Auth plugin registry — maps config keys (`auth.plugins.organization`)
// to the engine's plugin factories, so plugins are configured declaratively and
// app code never imports `better-auth/plugins` (ADR-0016).

import {
	admin,
	anonymous,
	bearer,
	emailOTP,
	jwt,
	magicLink,
	multiSession,
	organization,
	twoFactor,
	username,
} from "better-auth/plugins"

/** A plugin factory: turns its options into a Better Auth plugin instance. */
export type AuthPluginFactory = (options: Record<string, unknown>) => unknown

/**
 * The built-in plugin registry. Keys are the config keys under `auth.plugins`;
 * each maps to a Better Auth plugin factory.
 */
export const AUTH_PLUGINS: Record<string, AuthPluginFactory> = {
	organization: (options) => organization(options as never),
	admin: (options) => admin(options as never),
	jwt: (options) => jwt(options as never),
	bearer: (options) => bearer(options as never),
	anonymous: (options) => anonymous(options as never),
	username: (options) => username(options as never),
	"multi-session": (options) => multiSession(options as never),
	"magic-link": (options) => magicLink(options as never),
	"email-otp": (options) => emailOTP(options as never),
	"two-factor": (options) => twoFactor(options as never),
}

/**
 * Build plugin instances from a `{ name: options | false }` config map.
 *
 * `false` (or `{ enabled: false }`) disables a plugin. Unknown names throw so
 * typos surface at boot.
 *
 * @param pluginConfig - The plugin configuration map.
 * @returns The plugin instances.
 */
export function resolvePlugins(pluginConfig: Record<string, unknown> | undefined): unknown[] {
	if (pluginConfig === undefined) return []
	const plugins: unknown[] = []
	for (const [name, value] of Object.entries(pluginConfig)) {
		if (value === false) continue
		if (value === null || value === undefined) {
			plugins.push(buildPlugin(name, {}))
			continue
		}
		if (typeof value === "object" && (value as { enabled?: unknown }).enabled === false) continue
		plugins.push(buildPlugin(name, value as Record<string, unknown>))
	}
	return plugins
}

function buildPlugin(name: string, options: Record<string, unknown>): unknown {
	const factory = AUTH_PLUGINS[name]
	if (factory === undefined) {
		throw new Error(`unknown auth plugin "${name}" — available: ${Object.keys(AUTH_PLUGINS).join(", ")}`)
	}
	return factory(options)
}
