import { describe, expect, test } from "bun:test";

import { authPagePlan, DEFAULT_AUTH_PAGES } from "./pages";
import { validateAuthConfig } from "./validate";

describe("authPagePlan", () => {
  test("defaults plan every enabled screen in a stable order", () => {
    const plan = authPagePlan();
    expect(plan.map((entry) => entry.screen)).toEqual([
      "login",
      "register",
      "forgotPassword",
      "resetPassword",
      "verifyEmail",
      "acceptInvite",
    ]);
    expect(plan[0]?.path).toBe("/login");
    expect(plan[0]?.redirect).toBe("/panel");
  });

  test("disabled screens and a disabled section are omitted", () => {
    expect(authPagePlan({ ...DEFAULT_AUTH_PAGES, enabled: false })).toEqual([]);
    const plan = authPagePlan({
      ...DEFAULT_AUTH_PAGES,
      screens: { ...DEFAULT_AUTH_PAGES.screens, register: false },
    });
    expect(plan.some((entry) => entry.screen === "register")).toBe(false);
  });

  test("redirects are screen-specific", () => {
    const plan = authPagePlan({
      ...DEFAULT_AUTH_PAGES,
      redirects: {
        ...DEFAULT_AUTH_PAGES.redirects,
        afterReset: "/signin",
        afterVerify: "/welcome",
      },
    });
    expect(
      plan.find((entry) => entry.screen === "resetPassword")?.redirect
    ).toBe("/signin");
    expect(plan.find((entry) => entry.screen === "verifyEmail")?.redirect).toBe(
      "/welcome"
    );
    expect(plan.find((entry) => entry.screen === "login")?.redirect).toBe(
      "/panel"
    );
  });

  test("layout, social providers and branding flow through", () => {
    const plan = authPagePlan({
      ...DEFAULT_AUTH_PAGES,
      layout: "card",
      social: ["google"],
      branding: { title: "Acme" },
    });
    expect(plan[0]).toMatchObject({
      layout: "card",
      social: ["google"],
      branding: { title: "Acme" },
    });
  });
});

describe("auth.pages validation", () => {
  test("a partial section is accepted", () => {
    expect(() =>
      validateAuthConfig({ pages: { enabled: false } })
    ).not.toThrow();
    expect(() =>
      validateAuthConfig({ pages: { layout: "card" } })
    ).not.toThrow();
  });

  test("paths must be local and unique", () => {
    expect(() =>
      validateAuthConfig({ pages: { paths: { login: "login" } } })
    ).toThrow("auth.pages.paths.login");
    expect(() =>
      validateAuthConfig({ pages: { paths: { login: "/x", register: "/x" } } })
    ).toThrow("auth.pages.paths.register");
    expect(() =>
      validateAuthConfig({
        pages: { redirects: { afterLogin: "//evil.example" } },
      })
    ).toThrow("auth.pages.redirects.afterLogin");
  });

  test("unknown keys and bad layouts are rejected", () => {
    expect(() => validateAuthConfig({ pages: { nope: true } })).toThrow();
    expect(() =>
      validateAuthConfig({ pages: { layout: "fullscreen" } })
    ).toThrow("auth.pages.layout");
    expect(() => validateAuthConfig({ pages: { social: [1] } })).toThrow(
      "auth.pages.social"
    );
  });
});
