// Semantic token contract. Mirrors styles.css; no runtime CSS import here.

export const RADIUS_MULTIPLIERS = {
  sm: 0.6,
  md: 0.8,
  lg: 1,
  xl: 1.4,
  "2xl": 1.8,
  "3xl": 2.2,
  "4xl": 2.6,
} as const;

export type Density = "comfortable" | "compact" | "dense";
export type Accent =
  "neutral" | "blue" | "violet" | "emerald" | "amber" | "rose";
export type ThemeMode = "system" | "light" | "dark";

export interface DensityPreset {
  readonly control: string;
  readonly row: string;
  readonly cardPadding: string;
  readonly font: string;
}

export const DENSITY_PRESETS: Record<Density, DensityPreset> = {
  comfortable: {
    control: "2rem",
    row: "2.5rem",
    cardPadding: "1rem",
    font: "0.875rem",
  },
  compact: {
    control: "1.75rem",
    row: "2.5rem",
    cardPadding: "0.75rem",
    font: "0.8125rem",
  },
  dense: {
    control: "1.5rem",
    row: "2rem",
    cardPadding: "0.5rem",
    font: "0.75rem",
  },
};

export const ACCENTS: readonly Accent[] = [
  "neutral",
  "blue",
  "violet",
  "emerald",
  "amber",
  "rose",
];

export function radiusPx(
  key: keyof typeof RADIUS_MULTIPLIERS,
  base = 10
): string {
  return `${(base * RADIUS_MULTIPLIERS[key]).toFixed(2)}px`;
}
