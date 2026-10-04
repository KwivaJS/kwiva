// Default PII-redaction rules for `@kwiva/core`'s logger.
// See engineering/03-observability.md — "PII discipline: user ids, not emails,
// in span attributes by default; full-text values never in spans (query text
// is normalized, params redacted)."

import {
	CREDIT_CARD_NUMBER_PATTERN,
	DEFAULT_REDACT_FIELDS,
	EMAIL_ADDRESS_PATTERN,
	JWT_PATTERN,
	KR_RRN_PATTERN,
	US_SSN_PATTERN,
	type FieldPatterns,
	type RedactionPatterns,
} from "@logtape/redaction"

/** Sensitive field names that are always removed from log output. Includes
 * LogTape's built-in defaults (password, secret, token, etc.) plus HTTP-
 * specific headers and Kwiva-specific keys. */
export const REDACTED_FIELDS: FieldPatterns = [
	...DEFAULT_REDACT_FIELDS,
	"authorization",
	"cookie",
	"set-cookie",
	"x-api-key",
	"api-key",
	"access-token",
	"secret",
]

/** Regex-based patterns that redact email-shaped strings, credit cards, JWTs,
 * and SSNs wherever they appear inside property *values*. */
export const VALUE_REDACTION_PATTERNS: RedactionPatterns = [
	EMAIL_ADDRESS_PATTERN,
	CREDIT_CARD_NUMBER_PATTERN,
	JWT_PATTERN,
	US_SSN_PATTERN,
	KR_RRN_PATTERN,
]