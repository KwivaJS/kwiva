// Provider descriptors: login methods own their configuration.
//
// `providers: [emailPassword({ minPasswordLength: 8 }), oauth("github", { ... })]`
// replaces the parallel top-level `emailAndPassword` / `socialProviders` fields.
// Plugin-backed providers (magic link, passkey, ...) are normalized into plugin
// descriptors by `normalizeProviders`; capabilities (admin, organization, 2FA)
// stay in the separate `plugins` list.

/** Login methods Kwiva describes. */
export type AuthProviderKind =
  | "emailPassword"
  | "magicLink"
  | "emailOtp"
  | "oauth"
  | "passkey"
  | "username"
  | "phoneNumber"
  | "anonymous"
  | "oneTap"
  | "siwe"
  | "oneTimeToken"
  | "genericOAuth"
  | "apiKey"
  | "bearer"
  | "jwt"
  | "multiSession";

/** Email/password options. */
export interface EmailPasswordProviderOptions {
  /** Minimum password length (default 8). */
  minPasswordLength?: number;
  /** Maximum password length (default 128). */
  maxPasswordLength?: number;
  /** Require a verified email before sign-in. */
  requireEmailVerification?: boolean;
  /** Sign the user in after sign-up (default true). */
  autoSignIn?: boolean;
  /** App-supplied reset sender (receives the engine callback payload). */
  sendResetPassword?: unknown;
  /** App-supplied duplicate-signup hook. */
  onExistingUserSignUp?: unknown;
  /** Reset token lifetime in seconds. */
  resetPasswordTokenExpiresIn?: number;
}

/** Magic-link options (backed by the magicLink plugin). */
export interface MagicLinkProviderOptions {
  /** Link lifetime in seconds (default 300). */
  expiresIn?: number;
  /** Create users on first magic-link sign-in. */
  disableSignUp?: boolean;
  /** App-supplied sender (receives the engine callback payload). */
  sendMagicLink?: unknown;
}

/** Email OTP options (backed by the emailOTP plugin). */
export interface EmailOtpProviderOptions {
  /** OTP lifetime in seconds. */
  expiresIn?: number;
  /** Digits in the OTP (default 6). */
  otpLength?: number;
  /** App-supplied sender (receives the engine callback payload). */
  sendVerificationOTP?: unknown;
  /** Let OTPs verify emails without the verification flow. */
  overrideDefaultEmailVerification?: boolean;
  disableSignUp?: boolean;
}

/**
 * Social OAuth options. Credentials are always env references: the engine
 * reads the values at boot, the config never stores a literal secret.
 */
export interface OAuthProviderOptions {
  /** Env var holding the client id (default `${NAME}_CLIENT_ID`). */
  clientIdEnv?: string;
  /** Env var holding the client secret (default `${NAME}_CLIENT_SECRET`). */
  clientSecretEnv?: string;
  scope?: string[];
  /** Provider-specific extras passed through to the engine. */
  [option: string]: unknown;
}

/** Options for plugin-backed providers whose shape the plugin owns. */
export interface ProviderPluginOptions {
  [option: string]: unknown;
}

/** Per-kind option types. */
export interface AuthProviderOptionsMap {
  emailPassword: EmailPasswordProviderOptions;
  magicLink: MagicLinkProviderOptions;
  emailOtp: EmailOtpProviderOptions;
  oauth: OAuthProviderOptions;
  passkey: ProviderPluginOptions;
  username: ProviderPluginOptions;
  phoneNumber: ProviderPluginOptions;
  anonymous: ProviderPluginOptions;
  oneTap: ProviderPluginOptions;
  siwe: ProviderPluginOptions;
  oneTimeToken: ProviderPluginOptions;
  genericOAuth: ProviderPluginOptions;
  apiKey: ProviderPluginOptions;
  bearer: ProviderPluginOptions;
  jwt: ProviderPluginOptions;
  multiSession: ProviderPluginOptions;
}

/** Options for one provider kind. */
export type AuthProviderOptions<K extends AuthProviderKind> =
  AuthProviderOptionsMap[K];

/** One selected login method with its options. */
export interface AuthProviderDescriptor<
  K extends AuthProviderKind = AuthProviderKind,
> {
  readonly kind: K;
  readonly options: AuthProviderOptions<K>;
}

/** Every provider kind, in declaration order. */
export const AUTH_PROVIDER_KINDS: readonly AuthProviderKind[] = [
  "emailPassword",
  "magicLink",
  "emailOtp",
  "oauth",
  "passkey",
  "username",
  "phoneNumber",
  "anonymous",
  "oneTap",
  "siwe",
  "oneTimeToken",
  "genericOAuth",
  "apiKey",
  "bearer",
  "jwt",
  "multiSession",
];

/** Providers backed by a plugin (normalized into the plugin descriptor list). */
export const PROVIDER_PLUGIN_KINDS: ReadonlySet<AuthProviderKind> = new Set([
  "magicLink",
  "emailOtp",
  "passkey",
  "username",
  "phoneNumber",
  "anonymous",
  "oneTap",
  "siwe",
  "oneTimeToken",
  "genericOAuth",
  "apiKey",
  "bearer",
  "jwt",
  "multiSession",
]);
