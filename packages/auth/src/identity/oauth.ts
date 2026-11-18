// OAuth 2.0 authorization-code flow with PKCE (M5).
//
// Provider-agnostic: callers pass the endpoints. `authorizationUrl` builds the
// redirect; `exchangeCode` swaps the code for tokens; `fetchProfile` reads the
// user-info endpoint. `state` is a signed, single-purpose token (CSRF).

import { createHash, randomBytes } from "node:crypto";

import { signToken, verifyToken } from "./tokens";

const STATE_PURPOSE = "oauth-state";

export interface OAuthProviderConfig {
  readonly clientId: string;
  readonly clientSecret?: string;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly userInfoUrl?: string;
  readonly scopes?: ReadonlyArray<string>;
  readonly redirectUri?: string;
  /** Optional extra authorization params (`audience`, `prompt`, …). */
  readonly authorizationParams?: Readonly<Record<string, string>>;
}

export interface PkcePair {
  readonly verifier: string;
  readonly challenge: string;
  readonly method: "S256";
}

/** Generate an RFC 7636 S256 verifier/challenge pair. */
export function createPkcePair(): PkcePair {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256")
    .update(verifier, "utf8")
    .digest("base64url");
  return { verifier, challenge, method: "S256" };
}

export interface OAuthStateOptions {
  readonly secret: string;
  readonly ttlSeconds?: number;
  readonly now?: () => number;
  /** Extra claims (return path, invite code, …). */
  readonly claims?: Readonly<Record<string, unknown>>;
}

/** Signed `state` value (10 minute default). */
export function createOAuthState(options: OAuthStateOptions): string {
  return signToken(
    "oauth",
    {
      secret: options.secret,
      purpose: STATE_PURPOSE,
      ttlSeconds: options.ttlSeconds ?? 600,
      ...(options.now !== undefined ? { now: options.now } : {}),
    },
    { ...(options.claims ?? {}) }
  );
}

/** Verify a returned `state`; null when tampered/expired/wrong purpose. */
export function verifyOAuthState(
  state: string,
  options: OAuthStateOptions
): Record<string, unknown> | null {
  const payload = verifyToken(state, {
    secret: options.secret,
    purpose: STATE_PURPOSE,
    ttlSeconds: options.ttlSeconds ?? 600,
    ...(options.now !== undefined ? { now: options.now } : {}),
  });
  return payload;
}

export interface AuthorizationUrlOptions {
  readonly state: string;
  readonly codeChallenge: string;
  readonly redirectUri?: string;
  readonly scopes?: ReadonlyArray<string>;
  readonly extraParams?: Readonly<Record<string, string>>;
}

export interface OAuthTokens {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly tokenType: string;
  readonly expiresIn?: number;
  readonly scope?: string;
  readonly idToken?: string;
  readonly raw: Record<string, unknown>;
}

export interface ExchangeCodeOptions {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri?: string;
}

export interface OAuthClient {
  authorizationUrl(options: AuthorizationUrlOptions): string;
  exchangeCode(options: ExchangeCodeOptions): Promise<OAuthTokens>;
  fetchProfile<TProfile = Record<string, unknown>>(
    accessToken: string
  ): Promise<TProfile>;
}

function redirectFor(
  config: OAuthProviderConfig,
  override?: string
): string | undefined {
  return override ?? config.redirectUri;
}

function stringField(
  record: Record<string, unknown>,
  key: string
): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function numberField(
  record: Record<string, unknown>,
  key: string
): number | undefined {
  const value = record[key];
  return typeof value === "number" ? value : undefined;
}

function parseTokenResponse(parsed: Record<string, unknown>): OAuthTokens {
  const accessToken = stringField(parsed, "access_token");
  if (accessToken === undefined) {
    throw new Error("oauth: token response is missing access_token");
  }
  const expiresIn = numberField(parsed, "expires_in");
  const optional = (key: string): Record<string, string> => {
    const value = stringField(parsed, key);
    return value === undefined ? {} : { [key]: value };
  };
  return {
    accessToken,
    tokenType: stringField(parsed, "token_type") ?? "Bearer",
    raw: parsed,
    ...optional("refresh_token"),
    ...(expiresIn !== undefined ? { expiresIn } : {}),
    ...optional("scope"),
    ...optional("id_token"),
  };
}

function buildAuthorizationUrl(
  config: OAuthProviderConfig,
  options: AuthorizationUrlOptions
): string {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("state", options.state);
  url.searchParams.set("code_challenge", options.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  const scopes = options.scopes ?? config.scopes;
  if (scopes !== undefined && scopes.length > 0) {
    url.searchParams.set("scope", scopes.join(" "));
  }
  const redirect = redirectFor(config, options.redirectUri);
  if (redirect !== undefined) {
    url.searchParams.set("redirect_uri", redirect);
  }
  for (const [key, value] of Object.entries({
    ...(config.authorizationParams ?? {}),
    ...(options.extraParams ?? {}),
  })) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Create a provider client (endpoints supplied by the app/config). */
export function createOAuthClient(config: OAuthProviderConfig): OAuthClient {
  return {
    authorizationUrl(options) {
      return buildAuthorizationUrl(config, options);
    },
    async exchangeCode(options) {
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        code: options.code,
        code_verifier: options.codeVerifier,
        client_id: config.clientId,
      });
      const redirect = redirectFor(config, options.redirectUri);
      if (redirect !== undefined) body.set("redirect_uri", redirect);
      if (config.clientSecret !== undefined && config.clientSecret !== "") {
        body.set("client_secret", config.clientSecret);
      }
      const response = await fetch(config.tokenUrl, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: body.toString(),
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(
          `oauth: token exchange failed (${response.status}): ${text}`
        );
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        throw new Error("oauth: token response was not JSON");
      }
      return parseTokenResponse(parsed);
    },
    async fetchProfile<TProfile = Record<string, unknown>>(
      accessToken: string
    ): Promise<TProfile> {
      if (config.userInfoUrl === undefined) {
        throw new Error("oauth: `userInfoUrl` is not configured");
      }
      const response = await fetch(config.userInfoUrl, {
        headers: {
          authorization: `Bearer ${accessToken}`,
          accept: "application/json",
        },
      });
      if (!response.ok) {
        throw new Error(`oauth: profile request failed (${response.status})`);
      }
      return (await response.json()) as TProfile;
    },
  };
}
