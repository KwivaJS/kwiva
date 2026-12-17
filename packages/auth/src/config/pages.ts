// Auth page configuration. Presentation is owned by `@kwivajs/ui-kit/auth`;
// this section decides WHICH pages exist, where they live and where they go.
// `authPagePlan` is the deterministic hand-off to codegen or app code.

export interface AuthPagePaths {
  readonly login: string;
  readonly register: string;
  readonly forgotPassword: string;
  readonly resetPassword: string;
  readonly verifyEmail: string;
  readonly twoFactor: string;
  readonly acceptInvite: string;
}

export interface AuthPageScreens {
  readonly login: boolean;
  readonly register: boolean;
  readonly forgotPassword: boolean;
  readonly resetPassword: boolean;
  readonly verifyEmail: boolean;
  readonly twoFactor: boolean;
  readonly acceptInvite: boolean;
}

export interface AuthPageRedirects {
  readonly afterLogin: string;
  readonly afterLogout: string;
  readonly afterVerify: string;
  readonly afterReset: string;
}

export interface AuthPagesConfig {
  /** When false no auth page is planned (the app owns its screens). */
  readonly enabled: boolean;
  readonly layout: "split" | "card";
  readonly paths: AuthPagePaths;
  readonly screens: AuthPageScreens;
  /** Social provider ids rendered by the auth screens. */
  readonly social: readonly string[];
  readonly redirects: AuthPageRedirects;
  readonly branding: {
    readonly title?: string;
    readonly logo?: string;
    readonly terms?: string;
    readonly privacy?: string;
  };
}

export type AuthPageScreen = keyof AuthPageScreens;

export const DEFAULT_AUTH_PAGES: AuthPagesConfig = {
  enabled: true,
  layout: "split",
  paths: {
    login: "/login",
    register: "/register",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    verifyEmail: "/verify-email",
    twoFactor: "/two-factor",
    acceptInvite: "/accept-invite",
  },
  screens: {
    login: true,
    register: true,
    forgotPassword: true,
    resetPassword: true,
    verifyEmail: true,
    twoFactor: false,
    acceptInvite: true,
  },
  social: [],
  redirects: {
    afterLogin: "/panel",
    afterLogout: "/login",
    afterVerify: "/panel",
    afterReset: "/login",
  },
  branding: {},
};

const TITLES: Record<AuthPageScreen, string> = {
  login: "Sign in",
  register: "Create account",
  forgotPassword: "Forgot password",
  resetPassword: "Reset password",
  verifyEmail: "Verify email",
  twoFactor: "Two-factor authentication",
  acceptInvite: "Accept invite",
};

const ORDER: readonly AuthPageScreen[] = [
  "login",
  "register",
  "forgotPassword",
  "resetPassword",
  "verifyEmail",
  "twoFactor",
  "acceptInvite",
];

export interface AuthPagePlanEntry {
  readonly screen: AuthPageScreen;
  readonly path: string;
  readonly title: string;
  readonly layout: AuthPagesConfig["layout"];
  readonly redirect: string;
  readonly social: readonly string[];
  readonly branding: AuthPagesConfig["branding"];
}

function redirectFor(
  screen: AuthPageScreen,
  redirects: AuthPageRedirects
): string {
  if (screen === "resetPassword") return redirects.afterReset;
  if (screen === "verifyEmail") return redirects.afterVerify;
  return redirects.afterLogin;
}

/** Deterministic page plan: enabled screens only, in a stable order. */
export function authPagePlan(
  config: AuthPagesConfig = DEFAULT_AUTH_PAGES
): AuthPagePlanEntry[] {
  if (!config.enabled) return [];
  return ORDER.filter((screen) => config.screens[screen]).map((screen) => ({
    screen,
    path: config.paths[screen],
    title: TITLES[screen],
    layout: config.layout,
    redirect: redirectFor(screen, config.redirects),
    social: [...config.social],
    branding: config.branding,
  }));
}
