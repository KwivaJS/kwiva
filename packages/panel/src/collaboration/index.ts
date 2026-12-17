// Collaboration pack helpers: comments, attachments, subscriptions, shares.
// Persistence comes from `panelInternalUnits`; this module owns the pure rules.

export interface CommentInput {
  readonly resource: string;
  readonly resourceId: string;
  readonly author: string;
  readonly body: string;
}

/** Plain text only; Markdown is rendered escaped by the UI. */
export function normalizeComment(
  input: CommentInput
): CommentInput & { readonly body: string } {
  const body = input.body.trim();
  if (body.length === 0) throw new TypeError("comment body is required");
  if (body.length > 20_000) throw new TypeError("comment is too long");
  return { ...input, body };
}

export interface ShareGrant {
  readonly resource: string;
  readonly resourceId: string;
  readonly expiresAt?: Date;
  readonly readOnly?: boolean;
}

/** Hash a raw share token before storage; the raw token never persists. */
export async function hashShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function shareIsActive(
  share: { readonly expiresAt?: Date; readonly revokedAt?: Date },
  now = new Date()
): boolean {
  if (share.revokedAt !== undefined) return false;
  if (
    share.expiresAt !== undefined &&
    share.expiresAt.getTime() <= now.getTime()
  )
    return false;
  return true;
}

export function attachmentLimitMb(sizeMb: number, max = 20): boolean {
  return sizeMb > 0 && sizeMb <= max;
}
