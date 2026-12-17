import { definePage } from "@kwivajs/ui";
import type { FormEvent } from "react";

// Progressive-enhancement login: the form is server-rendered HTML; the
// submit handler is a module-level function (no hooks), so it is inert during
// SSR and active after hydration. On success the cookie is set by
// `POST /auth/login` and the browser navigates home.
async function submitLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const response = await fetch("/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    }),
  });
  if (response.ok) {
    window.location.assign("/");
    return;
  }
  const slot = form.querySelector("[data-error]");
  if (slot !== null) slot.textContent = "Invalid email or password.";
}

// LoginPage — `/login`. Guest-only enforcement is injected at boot (see
// `bootstrap/server.ts`): pages stay free of `@kwivajs/auth` runtime imports so
// the client bundle never meets `node:crypto`.
export const LoginPage = definePage({
  head: { title: "Sign in — Kwiva" },
  render: () => (
    <section className="login">
      <h2>Sign in</h2>
      <form className="login__form" onSubmit={submitLogin}>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit">Sign in</button>
        <p className="login__error" data-error="" role="alert" />
      </form>
    </section>
  ),
});
