// Auth config section types: everything except providers, plugins and
// authorization. The aggregate `AuthConfig` lives in `auth-config.ts`.
//
// These are Kwiva-owned structural types: Better Auth's own types never leave
// the package. Callbacks are typed structurally so app code stays engine-free.

/** Cookie options mapped onto Better Auth's session cookie settings. */
export interface AuthCookieOptions {
  name?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  domain?: string;
}

/** Session/cookie settings (Better Auth lifetimes are in seconds). */
export interface AuthSessionConfig {
  /** Session lifetime in seconds. */
  expiresIn?: number;
  /** How often the session is refreshed, in seconds. */
  updateAge?: number;
  /** Short-lived signed cookie cache in front of the session table. */
  cookieCache?: {
    enabled: boolean;
    maxAge?: number;
    strategy?: "compact" | "jwt" | "jwe";
  };
  /** Freshness window for sensitive operations, in seconds. */
  freshAge?: number;
  cookie?: AuthCookieOptions;
  /** Keep sessions in the database as well as the cookie. */
  storeSessionInDatabase?: boolean;
  /** Do not delete the database row when the cookie is cleared. */
  preserveSessionInDatabase?: boolean;
  /** Disable rolling refresh entirely. */
  disableRefresh?: boolean;
  /** Refresh in the background after the response is sent. */
  deferSessionRefresh?: boolean;
}

/** Email/password identity options (the `emailPassword()` provider). */
export interface EmailPasswordConfig {
  enabled: boolean;
  minPasswordLength?: number;
  maxPasswordLength?: number;
  requireEmailVerification?: boolean;
  autoSignIn?: boolean;
  /** App-supplied reset sender (receives the BA callback payload). */
  sendResetPassword?: unknown;
  /** App-supplied duplicate-signup hook. */
  onExistingUserSignUp?: unknown;
  /** Reset token lifetime in seconds. */
  resetPasswordTokenExpiresIn?: number;
}

/** Email verification settings (shared by email-based providers). */
export interface EmailVerificationConfig {
  sendVerificationEmail?: unknown;
  autoSignInAfterVerification?: boolean;
  sendOnSignUp?: boolean;
  sendOnSignIn?: boolean;
  /** Verification token lifetime in seconds. */
  expiresIn?: number;
}

/** One custom user field declared through Better Auth's `additionalFields`. */
export interface AuthUserFieldConfig {
  type: "string" | "number" | "boolean" | "date";
  required?: boolean;
  defaultValue?: unknown;
  input?: boolean;
  unique?: boolean;
  references?: { model: string; field: string };
  sortable?: boolean;
}

/** User model settings. */
export interface AuthUserConfig {
  modelName?: string;
  additionalFields?: Record<string, AuthUserFieldConfig>;
  changeEmail?: { enabled?: boolean };
  deleteUser?: { enabled?: boolean };
  /** App-supplied delete-account verification sender. */
  sendDeleteAccountVerification?: unknown;
}

/** Account model settings. */
export interface AuthAccountConfig {
  modelName?: string;
  encryptOAuthTokens?: boolean;
  updateAccountOnSignIn?: boolean;
  accountLinking?: {
    enabled?: boolean;
    trustedProviders?: string[];
    allowDifferentEmails?: boolean;
    allowUnverifiedEmail?: boolean;
  };
  password?: {
    minLength?: number;
    maxLength?: number;
    hash?: unknown;
    verify?: unknown;
  };
}

/** Verification model settings. */
export interface AuthVerificationConfig {
  modelName?: string;
  disableCleanup?: boolean;
  storeIdentifier?: "plain" | "hashed";
}

/** Secondary storage selector for sessions, rate limits and verification. */
export type SecondaryStorageConfig =
  | "kv"
  | { kind: "kv"; namespace?: string }
  | { kind: "redis"; urlEnv: string; keyPrefix?: string };

/** Rate-limit settings (Better Auth window semantics, in seconds). */
export interface AuthRateLimitConfig {
  enabled?: boolean;
  /** Window length in seconds (BA default 10). */
  window?: number;
  /** Max requests per window (BA default 100). */
  max?: number;
  /** Extra per-path rules keyed by BA path. */
  customRules?: Record<string, { window: number; max: number }>;
  /** Storage selector; defaults to the secondary storage when configured. */
  storage?: "memory" | "secondary-storage" | "database";
  modelName?: string;
}

/** Advanced options intentionally exposed by Kwiva. */
export interface AuthAdvancedDatabaseConfig {
  /** Id generation for engine tables (`"uuid"` matches relational apps). */
  generateId?: "uuid" | "serial" | false | (() => string);
  joins?: boolean;
  validateSchema?: boolean;
  schemaName?: string;
  useNumberId?: boolean;
}

export interface AuthAdvancedConfig {
  database?: AuthAdvancedDatabaseConfig;
  cookies?: unknown;
  cookiePrefix?: string;
  crossSubDomainCookies?: { enabled?: boolean; domain?: string };
  defaultCookieAttributes?: AuthCookieOptions;
  ipAddress?: {
    ipAddressHeaders?: string[];
    disableIpTracking?: boolean;
  };
  useSecureCookies?: boolean;
  disableCSRFCheck?: boolean;
  disableOriginCheck?: boolean;
  generateId?: unknown;
  backgroundTasks?: { enabled?: boolean; handler?: unknown };
}

/** Hooks run around every engine call. */
export interface AuthHooksConfig {
  before?: unknown;
  after?: unknown;
}

/** Client-side settings used by the generated auth client. */
export interface AuthClientConfig {
  baseURL?: string;
  plugins?: string[];
  inferAdditionalFields?: boolean;
}

/** Test-only settings, rejected in production. */
export interface AuthTestConfig {
  testUtils?: boolean;
}

/** Telemetry switch (engine-level anonymous usage data). */
export interface AuthTelemetryConfig {
  enabled?: boolean;
}

/** Extra engine sections Kwiva passes through with explicit types. */
export interface AuthEngineExtras {
  hooks?: AuthHooksConfig;
  telemetry?: AuthTelemetryConfig;
  /** Paths the engine should not serve. */
  disabledPaths?: string[];
  /** Experimental engine flags; keys are documented per BA release. */
  experimental?: Record<string, unknown>;
  /** Error/logger overrides (structurally typed). */
  onAPIError?: unknown;
  logger?: unknown;
}
