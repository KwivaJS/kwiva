// Shared login success payload (M5, A2).
//
// One home for the session/remember cookie build used by both `attempt`
// (verified credentials) and `login` (post-register, OAuth).

import type { Session, User } from "@kwiva/core";

import { commitRememberCookie, commitSession } from "../session";
import type { SessionOptions } from "../session";
import type { AttemptSuccess } from "./login";

/**
 * Build the success payload: identity + the `Set-Cookie` header(s) the
 * controller applies. Remember-me sessions add the long-lived cookie.
 */
export function buildSuccess(
  user: User,
  session: Session,
  options: SessionOptions,
  remember: boolean
): AttemptSuccess {
  const setCookie = commitSession(session, options);
  if (remember) {
    return {
      ok: true,
      user,
      session,
      setCookie,
      rememberCookie: commitRememberCookie(session, options),
    };
  }
  return { ok: true, user, session, setCookie };
}
