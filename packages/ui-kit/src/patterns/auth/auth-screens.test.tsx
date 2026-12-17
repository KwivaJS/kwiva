import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { EmailField, FieldError, FormMessage } from "./auth-fields";
import {
  AcceptInviteForm,
  ForgotPasswordForm,
  LoginForm,
  RegisterForm,
  ResetPasswordForm,
  TwoFactorForm,
  VerifyEmailForm,
} from "./auth-screens";

describe("auth page patterns", () => {
  test("every screen renders its primary action", () => {
    const cases: Array<[string, string]> = [
      ["Sign in", renderToStaticMarkup(<LoginForm />)],
      ["Create account", renderToStaticMarkup(<RegisterForm />)],
      ["Send reset link", renderToStaticMarkup(<ForgotPasswordForm />)],
      ["Update password", renderToStaticMarkup(<ResetPasswordForm />)],
      [
        "Resend email",
        renderToStaticMarkup(<VerifyEmailForm email="a@b.co" />),
      ],
      ["Verify", renderToStaticMarkup(<TwoFactorForm />)],
      [
        "Accept invite",
        renderToStaticMarkup(<AcceptInviteForm organization="Acme" />),
      ],
    ];
    for (const [action, html] of cases) expect(html).toContain(action);
  });

  test("identity context is rendered on verification and invite screens", () => {
    expect(
      renderToStaticMarkup(<VerifyEmailForm email="person@example.com" />)
    ).toContain("person@example.com");
    expect(
      renderToStaticMarkup(<AcceptInviteForm organization="Acme Corp" />)
    ).toContain("Acme Corp");
  });

  test("field errors surface once and mark the input invalid", () => {
    const html = renderToStaticMarkup(
      <LoginForm
        state={{ errors: { email: ["Enter a valid email", "Second"] } }}
      />
    );
    expect(html).toContain("Enter a valid email");
    expect(html).not.toContain("Second");
    expect(html).toContain('aria-invalid="true"');
  });

  test("pending state disables submission", () => {
    for (const html of [
      renderToStaticMarkup(<LoginForm state={{ pending: true }} />),
      renderToStaticMarkup(<RegisterForm state={{ pending: true }} />),
      renderToStaticMarkup(<TwoFactorForm state={{ pending: true }} />),
    ]) {
      expect(html).toMatch(/<button[^>]*disabled/);
    }
  });

  test("form messages are announced politely", () => {
    const html = renderToStaticMarkup(
      <ForgotPasswordForm state={{ message: "Check your inbox" }} />
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Check your inbox");
  });

  test("field helpers render empty states as nothing", () => {
    expect(renderToStaticMarkup(<FieldError />)).toBe("");
    expect(renderToStaticMarkup(<FormMessage />)).toBe("");
    expect(renderToStaticMarkup(<EmailField />)).toContain('type="email"');
  });
});
