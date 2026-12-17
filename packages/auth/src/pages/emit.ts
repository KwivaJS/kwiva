// Auth page codegen. The templates are framework-managed: configure
// `src/config/auth.ts`, or eject one with `kwiva publish auth-login`.

import { bunExists, bunJoinPath, bunWriteText } from "@kwivajs/core/bun-native";

import { DEFAULT_AUTH_PAGES, type AuthPagesConfig } from "../config/pages";

export const AUTH_LOGIN_MARKER = "@kwiva-generated auth-login";

function loginPagePath(root: string, config: AuthPagesConfig): string {
  return bunJoinPath(
    root,
    "src",
    "ui",
    "pages",
    `${config.paths.login.replace(/^\/+/, "")}.tsx`
  );
}

/** Reference login page source (ui-kit presentation, config-driven). */
export function loginPageSource(
  config: AuthPagesConfig = DEFAULT_AUTH_PAGES
): string {
  const brand = config.branding.title ?? "Kwiva";
  const legal =
    config.branding.terms !== undefined ||
    config.branding.privacy !== undefined;
  return `// ${AUTH_LOGIN_MARKER}
// Framework-managed: configure src/config/auth.ts, or run
// \`kwiva publish auth-login\` to eject this file and own it.
import { definePage } from "@kwivajs/ui";
import {
  AuthCard,
  AuthLayout,
  LegalFooter,
  LoginForm,
  SocialButtons,
} from "@kwivajs/ui-kit/auth";
import { useState } from "react";

const BRAND = ${JSON.stringify(brand)};
const SOCIAL: readonly string[] = ${JSON.stringify([...config.social])};
const AFTER_LOGIN = ${JSON.stringify(config.redirects.afterLogin)};
const SHOW_LEGAL = ${JSON.stringify(legal)};

function LoginCard() {
  const [message, setMessage] = useState("");
  return (
    <AuthCard title="Sign in" subtitle="Use your work account.">
      <LoginForm
        state={{ message }}
        social={
          <SocialButtons
            providers={SOCIAL}
            onSelect={(provider) =>
              setMessage(\`\${provider} sign-in is not wired yet.\`)
            }
          />
        }
        onSubmit={(values) =>
          setMessage(
            \`Signed in as \${values["email"] ?? "unknown"} → \${AFTER_LOGIN}\`
          )
        }
      />
      {SHOW_LEGAL && <LegalFooter />}
    </AuthCard>
  );
}

export const LoginPage = definePage({
  head: { title: "Sign in" },
  render: () => (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue." brand={BRAND}>
      <LoginCard />
    </AuthLayout>
  ),
});
`;
}

/** Write the configured login page; a published override is never touched. */
export async function emitAuthPages(
  root: string,
  config: AuthPagesConfig = DEFAULT_AUTH_PAGES
): Promise<string[]> {
  if (!config.enabled || !config.screens.login) return [];
  const path = loginPagePath(root, config);
  const existing = (await bunExists(path))
    ? await Bun.file(path).text()
    : undefined;
  if (existing !== undefined && !existing.includes(AUTH_LOGIN_MARKER)) {
    return [path];
  }
  const source = loginPageSource(config);
  if (existing !== source) await bunWriteText(path, source);
  return [path];
}

/** Eject the login page so the app owns it (`kwiva publish auth-login`). */
export async function publishAuthLogin(
  root: string,
  config: AuthPagesConfig = DEFAULT_AUTH_PAGES
): Promise<string> {
  const path = loginPagePath(root, config);
  await bunWriteText(
    path,
    loginPageSource(config).replace(
      AUTH_LOGIN_MARKER,
      "Published auth login (app-owned)"
    )
  );
  return path;
}
