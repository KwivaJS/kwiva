// Build descriptor for the app's Tailwind compiler. This package owns the CSS
// source and the source globs; the app's local @tailwindcss/cli does the compile.

export const STYLESHEET_SPECIFIER = "@kwivajs/ui-kit/styles.css";

/** Tailwind v4 `@source` line for this package (relative to styles.css). */
export const UI_SOURCE_DIRECTIVE = '@source "./src/**/*.{ts,tsx}";';

export interface UiAssetDescriptor {
  /** Import this in the app's stylesheet after `@import "tailwindcss"`. */
  readonly stylesheet: string;
  /** Extra `@source` lines the app should add for its own tree and Panel. */
  readonly sourceDirectives: readonly string[];
  /** Logical asset entry names emitted by the app build. */
  readonly entries: { readonly script: string; readonly stylesheet: string };
}

/** Descriptor consumed by `kwiva ui:gallery` and the app stylesheet setup. */
export function panelAssetDescriptor(appSource = "src"): UiAssetDescriptor {
  return {
    stylesheet: STYLESHEET_SPECIFIER,
    sourceDirectives: [
      UI_SOURCE_DIRECTIVE,
      `@source "./${appSource}/**/*.{ts,tsx}";`,
      '@source "../../node_modules/@kwivajs/panel/src/**/*.{ts,tsx}";',
    ],
    entries: { script: "client.js", stylesheet: "client.css" },
  };
}
