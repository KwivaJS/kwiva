import { describe, expect, test } from "bun:test";

import {
  apiTokenAuth,
  consumeRecoveryCode,
  createEmailVerifier,
  createMagicLink,
  createOAuthClient,
  createOAuthState,
  createPasswordReset,
  createPkcePair,
  generateApiToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hashApiToken,
  hashRecoveryCodes,
  hasPasswordConfirmation,
  issuePasswordConfirmation,
  parseBearer,
  signToken,
  totpCode,
  verifyApiToken,
  verifyOAuthState,
  verifyToken,
  verifyTotp,
} from "./index";

const SECRET = "test-secret";

describe("signed tokens", () => {
  test("roundtrip preserves claims and rejects purpose/expiry", () => {
    const token = signToken("user-1", {
      secret: SECRET,
      purpose: "test",
      ttlSeconds: 60,
    });
    const payload = verifyToken(token, { secret: SECRET, purpose: "test" });
    expect(payload?.sub).toBe("user-1");
    expect(verifyToken(token, { secret: SECRET, purpose: "other" })).toBeNull();
    expect(
      verifyToken(token, {
        secret: SECRET,
        purpose: "test",
        now: () => Date.now() + 120_000,
      })
    ).toBeNull();
    expect(
      verifyToken(token.replace(/.$/, "x"), {
        secret: SECRET,
        purpose: "test",
      })
    ).toBeNull();
  });
});

describe("password reset", () => {
  function setup() {
    const users = [{ id: "u1", email: "a@example.com" }];
    const writes: Array<{ id: string; hash: string }> = [];
    const flow = createPasswordReset({
      secret: SECRET,
      findUser: (email) => users.find((user) => user.email === email) ?? null,
      updatePassword: (user, hash) => {
        writes.push({ id: user.id, hash });
      },
    });
    return { flow, writes };
  }

  test("mints for known emails only and resets once", async () => {
    const { flow, writes } = setup();
    expect(await flow.request("missing@example.com")).toBeNull();
    const sent = await flow.request("a@example.com");
    expect(sent?.user.id).toBe("u1");

    expect(flow.reset(sent?.token ?? "", "short")).rejects.toThrow();
    expect(await flow.reset(sent?.token ?? "", "long-enough")).not.toBeNull();
    expect(writes[0]?.id).toBe("u1");
    expect(writes[0]?.hash.startsWith("scrypt$")).toBe(true);
    expect(await flow.reset(sent?.token ?? "", "long-enough")).toBeNull();
  });
});

describe("email verification", () => {
  test("verifies and marks the user", async () => {
    let marked = false;
    const verifier = createEmailVerifier({
      secret: SECRET,
      findUser: (id) => (id === "u1" ? { id: "u1" } : null),
      markVerified: () => {
        marked = true;
      },
    });
    const { token } = await verifier.send({ id: "u1" });
    const user = await verifier.verify(token);
    expect(user?.id).toBe("u1");
    expect(marked).toBe(true);
  });
});

describe("magic link", () => {
  test("consumes the token exactly once", async () => {
    const sent: string[] = [];
    const link = createMagicLink({
      secret: SECRET,
      findUser: (email) =>
        email === "a@example.com" ? { id: "u1", email } : null,
      onSend: (_user, token) => {
        sent.push(token);
      },
    });
    expect(await link.send("missing@example.com")).toBeNull();
    expect((await link.send("a@example.com"))?.token).toBe(sent[0]);
    expect((await link.verify(sent[0] ?? ""))?.id).toBe("u1");
    expect(await link.verify(sent[0] ?? "")).toBeNull();
  });
});

describe("TOTP", () => {
  test("matches the RFC 6238 SHA-1 vector", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(totpCode(secret, { at: 59_000 })).toBe("287082");
    expect(verifyTotp(secret, "287082", { at: 59_000 })).toBe(true);
    expect(verifyTotp(secret, "287082", { at: 59_000, window: 0 })).toBe(true);
    expect(verifyTotp(secret, "000000", { at: 59_000 })).toBe(false);
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]+$/);
  });

  test("recovery codes consume individually", () => {
    const codes = generateRecoveryCodes(3);
    const hashes = hashRecoveryCodes(codes);
    const first = consumeRecoveryCode(codes[0] ?? "", hashes);
    expect(first.ok).toBe(true);
    expect(first.remaining).toHaveLength(2);
    expect(consumeRecoveryCode(codes[1] ?? "", first.remaining).ok).toBe(true);
    expect(consumeRecoveryCode("nope-nope", hashes).ok).toBe(false);
  });
});

describe("API tokens", () => {
  test("hashes, verifies, parses bearer headers", () => {
    const pair = generateApiToken();
    expect(pair.plaintext.startsWith("kwiva_")).toBe(true);
    expect(hashApiToken(pair.plaintext)).toBe(pair.hashed);
    expect(verifyApiToken(pair.plaintext, pair.hashed)).toBe(true);
    expect(parseBearer(`Bearer ${pair.plaintext}`)).toBe(pair.plaintext);
    expect(parseBearer("Basic abc")).toBeNull();
    expect(typeof apiTokenAuth).toBe("function");
  });
});

describe("OAuth", () => {
  test("builds the authorization URL with PKCE and verifies state", () => {
    const client = createOAuthClient({
      clientId: "client",
      authorizeUrl: "https://provider.example/authorize",
      tokenUrl: "https://provider.example/token",
      userInfoUrl: "https://provider.example/me",
      redirectUri: "https://app.example/callback",
      scopes: ["openid", "email"],
    });
    const pkce = createPkcePair();
    const state = createOAuthState({ secret: SECRET });
    expect(pkce.method).toBe("S256");
    expect(verifyOAuthState(state, { secret: SECRET })).not.toBeNull();
    const url = new URL(
      client.authorizationUrl({
        state,
        codeChallenge: pkce.challenge,
      })
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe("openid email");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://app.example/callback"
    );
  });
});

describe("password confirmation", () => {
  test("only matches the issuing user", () => {
    const cookie = issuePasswordConfirmation("u1", { secret: SECRET });
    expect(cookie.maxAge).toBe(3 * 60 * 60);
    expect(
      hasPasswordConfirmation(cookie.value, "u1", { secret: SECRET })
    ).toBe(true);
    expect(
      hasPasswordConfirmation(cookie.value, "u2", { secret: SECRET })
    ).toBe(false);
  });
});
