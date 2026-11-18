// @kwiva/auth — identity domain (M5, R2b Wave 2): tokens, password reset,
// email verification, magic links, TOTP, API tokens, OAuth, password
// confirmation.

export {
  createMemoryTokenStore,
  decodeToken,
  signToken,
  verifyToken,
} from "./tokens";
export type { ConsumedTokenStore, TokenOptions, TokenPayload } from "./tokens";
export {
  createMemoryPasswordResetStore,
  createPasswordReset,
} from "./password-reset";
export type {
  PasswordReset,
  PasswordResetOptions,
  PasswordResetTokenStore,
  PasswordResetUser,
} from "./password-reset";
export {
  createEmailVerifier,
  isEmailVerified,
  verified,
} from "./email-verification";
export type {
  EmailVerificationOptions,
  EmailVerifier,
  VerifiedOptions,
  VerifiedUser,
} from "./email-verification";
export { createMagicLink } from "./magic-link";
export type { MagicLink, MagicLinkOptions, MagicLinkUser } from "./magic-link";
export {
  base32Decode,
  base32Encode,
  consumeRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  hashRecoveryCodes,
  totpCode,
  totpUri,
  verifyTotp,
} from "./two-factor";
export type {
  RecoveryConsumeResult,
  TotpOptions,
  TotpUriOptions,
  VerifyTotpOptions,
} from "./two-factor";
export {
  apiTokenAuth,
  authorizeHeader,
  DEFAULT_TOKEN_PREFIX,
  generateApiToken,
  hashApiToken,
  parseBearer,
  verifyApiToken,
} from "./api-tokens";
export type { ApiTokenAuthOptions, ApiTokenPair } from "./api-tokens";
export {
  createOAuthClient,
  createOAuthState,
  createPkcePair,
  verifyOAuthState,
} from "./oauth";
export type {
  AuthorizationUrlOptions,
  ExchangeCodeOptions,
  OAuthClient,
  OAuthProviderConfig,
  OAuthStateOptions,
  OAuthTokens,
  PkcePair,
} from "./oauth";
export {
  hasPasswordConfirmation,
  issuePasswordConfirmation,
  passwordConfirmation,
} from "./password-confirmation";
export type {
  PasswordConfirmationCookie,
  PasswordConfirmationOptions,
} from "./password-confirmation";
