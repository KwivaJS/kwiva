// Normalize provider descriptors into the engine-shaped fields.
//
// One place derives `emailAndPassword`, `socialProviders` and the identity
// plugin descriptors from `providers`. Validation runs before this; the
// result only fills defaults.

import type { AuthPluginConfig, AuthPluginKind } from "../plugins";
import type { EmailPasswordConfig } from "../section";
import type {
  AuthProviderDescriptor,
  AuthProviderKind,
  OAuthProviderOptions,
} from "./descriptor";

/** Normalized social provider: credentials as env refs, never literals. */
export interface SocialProviderConfig extends OAuthProviderOptions {
  clientIdEnv: string;
  clientSecretEnv: string;
}

/** Provider-derived parts of the auth section. */
export interface NormalizedProviders {
  emailAndPassword?: EmailPasswordConfig;
  socialProviders: Record<string, SocialProviderConfig>;
  plugins: AuthPluginConfig[];
}

/** Provider kind -> the plugin that implements it (when plugin-backed). */
export const PLUGIN_KIND_BY_PROVIDER: Partial<
  Record<AuthProviderKind, AuthPluginKind>
> = {
  magicLink: "magicLink",
  emailOtp: "emailOTP",
  passkey: "passkey",
  username: "username",
  phoneNumber: "phoneNumber",
  anonymous: "anonymous",
  oneTap: "oneTap",
  siwe: "siwe",
  oneTimeToken: "oneTimeToken",
  genericOAuth: "genericOAuth",
  apiKey: "apiKey",
  bearer: "bearer",
  jwt: "jwt",
  multiSession: "multiSession",
};

/** Default env var name for a provider credential (`GITHUB_CLIENT_ID`). */
export function providerEnvName(provider: string, suffix: string): string {
  const name = provider.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  return `${name}_${suffix}`;
}

/** Derive engine fields from the provider list. */
export function normalizeProviders(
  providers: readonly AuthProviderDescriptor[] = []
): NormalizedProviders {
  const plugins: AuthPluginConfig[] = [];
  const socialProviders: Record<string, SocialProviderConfig> = {};
  let emailAndPassword: EmailPasswordConfig | undefined;
  for (const provider of providers) {
    if (provider.kind === "emailPassword") {
      emailAndPassword = { enabled: true, ...provider.options };
      continue;
    }
    if (provider.kind === "oauth") {
      const { provider: name, options } =
        provider as AuthProviderDescriptor<"oauth"> & { provider: string };
      const { clientIdEnv, clientSecretEnv, ...rest } = options;
      socialProviders[name] = {
        ...rest,
        clientIdEnv: clientIdEnv ?? providerEnvName(name, "CLIENT_ID"),
        clientSecretEnv:
          clientSecretEnv ?? providerEnvName(name, "CLIENT_SECRET"),
      };
      continue;
    }
    const pluginKind = PLUGIN_KIND_BY_PROVIDER[provider.kind];
    if (pluginKind !== undefined) {
      const options = provider.options as Record<string, unknown>;
      plugins.push(
        Object.keys(options).length > 0
          ? { kind: pluginKind, options }
          : { kind: pluginKind }
      );
    }
  }
  return {
    ...(emailAndPassword !== undefined ? { emailAndPassword } : {}),
    socialProviders,
    plugins,
  };
}
